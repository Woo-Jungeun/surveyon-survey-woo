using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using CoreApi.Common;
using CoreApi.Services;

namespace CoreApi.Infrastructure;

/// <summary>
/// 설문온 표준 중앙 토큰 인증 필터 (P 서버 /APIs/p/Login/token/validate 연동)
/// - 1순위: X-Auth-Token 헤더, 2순위: Authorization Bearer, 3순위: Cookie["TOKEN"], 4순위: Cookie["X-Auth-Token"]
/// - 실제 클라이언트 IP(X-Client-IP) 역추적 전달 및 AUTH_OK_{token}_{clientIp} 캐시 격리
/// - 프론트 하위 호환 100% 보장: 요청 DTO의 기존 user 필드는 에러 없이 수용하되,
///   내부 실행 주체(HttpContext.Items["UserId"])는 반드시 P 서버 검증 확정 UserId로 덮어씀(Override)
/// - DisableAuth는 오직 Development 환경에서만 허용 (운영 오설정 방어)
/// </summary>
public class AuthCheckFilter : IAsyncAuthorizationFilter
{
    public const string CustomerGroupPrefix = "99999999";

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IMemoryCache _cache;
    private readonly AuthOptions _opt;
    private readonly ErrorCodeService _errService;
    private readonly ILogger<AuthCheckFilter> _logger;
    private readonly IHostEnvironment? _env;

    private sealed record CachedAuthEntry(string UserId, string GroupCode, string GroupPosition);

    public AuthCheckFilter(
        IHttpClientFactory httpClientFactory,
        IMemoryCache cache,
        IOptions<AuthOptions> opt,
        ErrorCodeService errService,
        ILogger<AuthCheckFilter> logger,
        IHostEnvironment? env = null)
    {
        _httpClientFactory = httpClientFactory;
        _cache = cache;
        _opt = opt.Value;
        _errService = errService;
        _logger = logger;
        _env = env;
    }

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        // 0) CORS Preflight 통과
        if (HttpMethods.IsOptions(context.HttpContext.Request.Method))
            return;

        // 1) Health / Error 엔드포인트 및 개발 환경 Swagger 통과
        var path = context.HttpContext.Request.Path.Value ?? "";
        bool isDevEnv = _env is null || _env.IsDevelopment();
        if ((isDevEnv && path.StartsWith("/swagger", StringComparison.OrdinalIgnoreCase))
            || path.StartsWith("/health", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/api/health", StringComparison.OrdinalIgnoreCase)
            || path.Equals("/error", StringComparison.OrdinalIgnoreCase))
            return;

        // 2) [AllowAnonymous] 통과
        if (context.ActionDescriptor.EndpointMetadata.OfType<IAllowAnonymous>().Any())
            return;

        string clientIp = ClientIpResolver.Resolve(
            context.HttpContext,
            _opt.TrustedProxyIps,
            _opt.ProxyCheckMode,
            _logger);
        context.HttpContext.Items[HttpContextKeys.ClientIp] = clientIp;

        // 3) 로컬 개발 모드 (DisableAuth=true): 오직 Development 환경에서만 허용
        if (_opt.DisableAuth)
        {
            if (isDevEnv)
            {
                var devUser = context.HttpContext.Request.Headers["X-Dev-User"].FirstOrDefault()?.Trim();
                if (string.IsNullOrWhiteSpace(devUser))
                {
                    devUser = string.IsNullOrWhiteSpace(_opt.DefaultDevUserId) ? "syhong" : _opt.DefaultDevUserId.Trim();
                }

                var devGroupCode = context.HttpContext.Request.Headers["X-Dev-GroupCode"].FirstOrDefault()?.Trim() ?? string.Empty;
                if (string.IsNullOrEmpty(devGroupCode) && string.Equals(devUser, AccessControlService.MasterUserId, StringComparison.Ordinal))
                {
                    devGroupCode = AccessControlService.MasterGroupCode;
                }

                ApplyAuthenticatedContext(context.HttpContext, devUser, devGroupCode, "DEV");
                return;
            }

            _logger.LogCritical(
                "SECURITY ALERT: Auth:DisableAuth=true detected in non-Development environment ({Env}). Ignoring DisableAuth and enforcing token validation.",
                _env?.EnvironmentName);
        }

        // 4) 토큰 추출 (1: X-Auth-Token, 2: Authorization Bearer, 3: Cookie["TOKEN"], 4: Cookie["X-Auth-Token"])
        string token = ExtractToken(context.HttpContext.Request, _opt.HeaderName);

        // 토큰 누락 또는 공백 문자 포함 시 즉시 401 차단 (.Trim() 보정 없이 엄격 검증)
        if (string.IsNullOrEmpty(token) || token.Any(char.IsWhiteSpace))
        {
            _logger.LogWarning("AuthCheck failed: missing or invalid whitespace token. Path={Path}", SanitizeForLog(path));
            var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "인증 토큰이 필요합니다.", "401", context.HttpContext.RequestAborted);
            context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
            return;
        }

        // 상한(기본 64KB) 이내의 JSON/Form에서만 레거시 user 힌트를 안전하게 조회 (Pre-Auth Memory DoS 방어)
        var bodyUserId = await ResolveUserIdFromBodyBoundedAsync(context, Math.Max(1024, _opt.MaxPreAuthBodyScanBytes));
        var safeForwardUser = (!string.IsNullOrEmpty(bodyUserId) && !bodyUserId.Any(char.IsWhiteSpace))
            ? bodyUserId
            : string.Empty;

        var cacheKey = $"AUTH_OK_{token}_{clientIp}";
        if (_cache.TryGetValue(cacheKey, out CachedAuthEntry? cached) && cached is not null && !string.IsNullOrEmpty(cached.UserId))
        {
            // 하위 호환 + IDOR 방어: 요청 Body의 user가 달라도 에러로 막지 않고 검증된 토큰 소유자(cached.UserId)로 강제 Override
            if (!string.IsNullOrEmpty(bodyUserId) && !string.Equals(cached.UserId, bodyUserId, StringComparison.Ordinal))
            {
                _logger.LogWarning(
                    "AuthCheck IDOR override (cache): request body user '{BodyUser}' overridden with token owner '{TokenUser}'. Path={Path}",
                    SanitizeForLog(bodyUserId),
                    SanitizeForLog(cached.UserId),
                    SanitizeForLog(path));
            }

            if (!_opt.AllowCustomerGroup && cached.GroupCode.StartsWith(CustomerGroupPrefix, StringComparison.Ordinal))
            {
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Forbidden, "고객 계정은 해당 서비스에 접근할 수 없습니다.", "403", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Forbidden, errText, StatusCodes.Status403Forbidden, context.HttpContext.TraceIdentifier);
                return;
            }

            ApplyAuthenticatedContext(context.HttpContext, cached.UserId, cached.GroupCode, cached.GroupPosition);
            return;
        }

        // 5) 중앙 AuthCore(P 서버) 토큰 검증 호출
        try
        {
            var client = _httpClientFactory.CreateClient("AuthCore");
            using var req = new HttpRequestMessage(HttpMethod.Post, _opt.ValidatePath);
            var jsonContent = JsonSerializer.Serialize(new ValidateRequest { user = safeForwardUser });
            req.Content = new StringContent(jsonContent, Encoding.UTF8, "application/json");
            req.Headers.Add(_opt.HeaderName, token);

            if (!string.IsNullOrWhiteSpace(_opt.InternalKey))
            {
                req.Headers.Add(_opt.InternalKeyHeaderName, _opt.InternalKey);
            }
            // 로컬 개발 루프백(127.0.0.1, ::1) 호출 시에는 P 서버 로그인 LAN IP와의 바인딩 불일치(704) 방지를 위해 X-Client-IP 생략
            if (!string.IsNullOrWhiteSpace(clientIp) &&
                !ClientIpResolver.IsLoopbackIp(clientIp) &&
                !string.IsNullOrWhiteSpace(_opt.ClientIpHeaderName))
            {
                req.Headers.Add(_opt.ClientIpHeaderName, clientIp);
            }

            using var res = await client.SendAsync(req, context.HttpContext.RequestAborted);

            if (!res.IsSuccessStatusCode)
            {
                _logger.LogWarning("AuthCheck failed: rejected by AuthCore. Path={Path} Status={StatusCode}", SanitizeForLog(path), (int)res.StatusCode);
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "유효하지 않거나 만료된 인증 토큰입니다.", "401", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
                return;
            }

            var resString = await res.Content.ReadAsStringAsync(context.HttpContext.RequestAborted);
            AuthValidationResponse? resModel;
            try
            {
                resModel = JsonSerializer.Deserialize<AuthValidationResponse>(resString, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            }
            catch
            {
                _logger.LogWarning("AuthCheck failed: validate response parse error. Path={Path}", SanitizeForLog(path));
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "인증 응답 파싱에 실패했습니다.", "401", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
                return;
            }

            // HTTP 200이어도 반드시 success == "777" AND resultjson.valid == true 동시 검증
            if (resModel is null || resModel.success != ErrorCodes.Success || resModel.resultjson is null || !resModel.resultjson.valid)
            {
                string failCode = (resModel is not null && !string.IsNullOrWhiteSpace(resModel.success) && resModel.success != ErrorCodes.Success)
                    ? resModel.success.Trim()
                    : ErrorCodes.Unauthorized;
                string defaultMsg = failCode == ErrorCodes.ExternalAccessRestricted
                    ? "비정상적 접속을 제한 합니다."
                    : "인증 검증 실패: 유효하지 않은 토큰입니다.";

                _logger.LogWarning("AuthCheck failed: validate rejected. Path={Path} Code={Code}", SanitizeForLog(path), SanitizeForLog(failCode));
                var errText = await _errService.GetErrorTextAsync(failCode, defaultMsg, "401", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(failCode, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
                return;
            }

            // Fail-Closed: P 서버 응답에 userId가 비어 있으면 미검증 Body userId로 절대 폴백하지 않고 401 차단
            var resolvedUserId = resModel.resultjson.userId?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(resolvedUserId))
            {
                _logger.LogWarning("AuthCheck failed: AuthCore returned empty userId. Path={Path}", SanitizeForLog(path));
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "인증 사용자 식별 정보를 확인할 수 없습니다.", "401", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
                return;
            }

            if (!string.IsNullOrEmpty(bodyUserId) && !string.Equals(resolvedUserId, bodyUserId, StringComparison.Ordinal))
            {
                _logger.LogWarning(
                    "AuthCheck IDOR override: request body user '{BodyUser}' overridden with token owner '{TokenUser}'. Path={Path}",
                    SanitizeForLog(bodyUserId),
                    SanitizeForLog(resolvedUserId),
                    SanitizeForLog(path));
            }

            var groupCode = resModel.resultjson.groupCode?.Trim() ?? string.Empty;
            var groupPosition = resModel.resultjson.groupPosition?.Trim() ?? string.Empty;

            // 고객 계정(99999999%)의 사내 전용 API 접근 403 차단
            if (!_opt.AllowCustomerGroup && groupCode.StartsWith(CustomerGroupPrefix, StringComparison.Ordinal))
            {
                _logger.LogWarning(
                    "AuthCheck blocked customer account on internal API. User={User} GroupCode={GroupCode} Path={Path}",
                    SanitizeForLog(resolvedUserId),
                    SanitizeForLog(groupCode),
                    SanitizeForLog(path));
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Forbidden, "고객 계정은 해당 서비스에 접근할 수 없습니다.", "403", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Forbidden, errText, StatusCodes.Status403Forbidden, context.HttpContext.TraceIdentifier);
                return;
            }

            ApplyAuthenticatedContext(context.HttpContext, resolvedUserId, groupCode, groupPosition);

            _cache.Set(
                cacheKey,
                new CachedAuthEntry(resolvedUserId, groupCode, groupPosition),
                TimeSpan.FromSeconds(Math.Max(1, _opt.CacheSeconds)));
        }
        catch (OperationCanceledException) when (context.HttpContext.RequestAborted.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "AuthCheck exception on path={Path}", SanitizeForLog(path));
            var errText = await _errService.GetErrorTextAsync(ErrorCodes.InternalServerError, "인증 서비스 연동 중 오류가 발생했습니다.", "500", context.HttpContext.RequestAborted);
            context.Result = BuildErrorResult(ErrorCodes.InternalServerError, errText, StatusCodes.Status500InternalServerError, context.HttpContext.TraceIdentifier);
        }
    }

    public static string ExtractToken(HttpRequest request, string headerName = "X-Auth-Token")
    {
        if (request.Headers.TryGetValue(headerName, out var extractedToken) && !string.IsNullOrEmpty(extractedToken.ToString()))
        {
            return extractedToken.ToString();
        }
        if (request.Headers.TryGetValue("Authorization", out var authHeader) && !string.IsNullOrEmpty(authHeader.ToString()))
        {
            var raw = authHeader.ToString();
            return raw.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
                ? raw.Substring("Bearer ".Length)
                : raw;
        }
        if (request.Cookies.TryGetValue("TOKEN", out var cookieToken) && !string.IsNullOrEmpty(cookieToken))
        {
            return cookieToken;
        }
        if (request.Cookies.TryGetValue(headerName, out var authCookieToken) && !string.IsNullOrEmpty(authCookieToken))
        {
            return authCookieToken;
        }
        return string.Empty;
    }

    private static JsonResult BuildErrorResult(string errorCode, string message, int statusCode, string? requestId)
        => new(ApiResponse.Error(errorCode, message, requestId)) { StatusCode = statusCode };

    private static void ApplyAuthenticatedContext(HttpContext context, string userId, string groupCode, string groupPosition)
    {
        var resolved = userId.Trim();
        context.Items[HttpContextKeys.UserId] = resolved;
        context.Items[HttpContextKeys.GroupCode] = groupCode;
        context.Items[HttpContextKeys.GroupPosition] = groupPosition;
        context.Items[HttpContextKeys.BodyUserKey] = resolved;
        context.Items[HttpContextKeys.BodyUserId] = Guid.TryParse(resolved, out var guid)
            ? guid
            : DeriveGuid(resolved);
    }

    private static async Task<string> ResolveUserIdFromBodyBoundedAsync(AuthorizationFilterContext context, int maxBytes)
    {
        var request = context.HttpContext.Request;
        if (!HttpMethods.IsPost(request.Method) && !HttpMethods.IsPut(request.Method) && !HttpMethods.IsPatch(request.Method))
            return string.Empty;

        if (request.ContentLength.HasValue && request.ContentLength.Value > maxBytes)
            return string.Empty;

        if (request.HasFormContentType)
        {
            try
            {
                var form = await request.ReadFormAsync(context.HttpContext.RequestAborted);
                foreach (var key in new[] { "user", "username", "userid", "user_id" })
                {
                    if (form.TryGetValue(key, out var formVal) && !string.IsNullOrWhiteSpace(formVal))
                    {
                        return formVal.ToString();
                    }
                }
            }
            catch
            {
                return string.Empty;
            }
            return string.Empty;
        }

        var contentType = request.ContentType ?? string.Empty;
        if (!contentType.Contains("application/json", StringComparison.OrdinalIgnoreCase))
            return string.Empty;

        try
        {
            request.EnableBuffering();
            request.Body.Position = 0;

            using var reader = new StreamReader(request.Body, Encoding.UTF8, detectEncodingFromByteOrderMarks: false, bufferSize: 1024, leaveOpen: true);
            var buffer = new char[maxBytes + 1];
            int totalRead = 0;
            while (totalRead < buffer.Length)
            {
                int read = await reader.ReadAsync(buffer.AsMemory(totalRead, buffer.Length - totalRead), context.HttpContext.RequestAborted);
                if (read == 0) break;
                totalRead += read;
            }
            request.Body.Position = 0;

            if (totalRead == 0 || totalRead > maxBytes)
                return string.Empty;

            var body = new string(buffer, 0, totalRead);
            if (string.IsNullOrWhiteSpace(body)) return string.Empty;

            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return string.Empty;

            return TryGetString(doc.RootElement, "user")
                ?? TryGetString(doc.RootElement, "username")
                ?? TryGetString(doc.RootElement, "userid")
                ?? TryGetString(doc.RootElement, "user_id")
                ?? string.Empty;
        }
        catch
        {
            try { request.Body.Position = 0; } catch { /* ignore */ }
            return string.Empty;
        }
    }

    private static string? TryGetString(JsonElement root, string name)
    {
        if (!root.TryGetProperty(name, out var prop)) return null;
        var raw = prop.ValueKind == JsonValueKind.String ? prop.GetString() : prop.ToString();
        return string.IsNullOrEmpty(raw) ? null : raw;
    }

    private static Guid DeriveGuid(string value)
    {
        Span<byte> hash = stackalloc byte[32];
        SHA256.HashData(Encoding.UTF8.GetBytes(value), hash);
        return new Guid(hash[..16]);
    }

    private static string SanitizeForLog(string? raw)
        => string.IsNullOrEmpty(raw) ? string.Empty : raw.Replace("\r", "").Replace("\n", "");
}
