using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using CoreApi.Common;
using CoreApi.Services;

namespace CoreApi.Infrastructure;

/// <summary>
/// 설문온 표준 중앙 토큰 인증 필터 (HSRTapi 기준 정렬)
/// - 1순위: X-Auth-Token 헤더, 2순위: Authorization Bearer, 3순위: Cookie["TOKEN"]
/// - 실제 클라이언트 IP(X-Client-IP) 역추적 전달 및 (token + clientIp) 캐시 격리
/// - 외부망 비정상 접속 제한(402) 및 외부 고객 그룹(99999999%) 접근 제어
/// - HOpen.public.pro_error_code 기반 에러 메시지 자동 매핑
/// </summary>
public class AuthCheckFilter : IAsyncAuthorizationFilter
{
    public const string CustomerGroupPrefix = "99999999";

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IMemoryCache _cache;
    private readonly AuthOptions _opt;
    private readonly ErrorCodeService _errService;
    private readonly ILogger<AuthCheckFilter> _logger;

    private sealed record CachedAuthEntry(string UserId, string GroupCode, string GroupPosition);

    public AuthCheckFilter(
        IHttpClientFactory httpClientFactory,
        IMemoryCache cache,
        IOptions<AuthOptions> opt,
        ErrorCodeService errService,
        ILogger<AuthCheckFilter> logger)
    {
        _httpClientFactory = httpClientFactory;
        _cache = cache;
        _opt = opt.Value;
        _errService = errService;
        _logger = logger;
    }

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        // 0) CORS Preflight 통과
        if (HttpMethods.IsOptions(context.HttpContext.Request.Method))
            return;

        // 1) Swagger / Health 엔드포인트 통과
        var path = context.HttpContext.Request.Path.Value ?? "";
        if (path.StartsWith("/swagger", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/health", StringComparison.OrdinalIgnoreCase)
            || path.StartsWith("/api/health", StringComparison.OrdinalIgnoreCase))
            return;

        // 2) [AllowAnonymous] 통과
        if (context.ActionDescriptor.EndpointMetadata.OfType<IAllowAnonymous>().Any())
            return;

        string clientIp = ClientIpResolver.Resolve(context.HttpContext);
        context.HttpContext.Items[HttpContextKeys.ClientIp] = clientIp;

        // 3) 로컬 개발 모드 (DisableAuth=true): X-Dev-User / X-Dev-GroupCode 헤더로 페르소나 전환 지원
        if (_opt.DisableAuth)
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

        // 4) 토큰 추출 (1: X-Auth-Token, 2: Authorization Bearer, 3: Cookie["TOKEN"])
        string token = ExtractToken(context.HttpContext.Request, _opt.HeaderName);

        // 토큰 누락 또는 공백 문자 포함 시 즉시 401 차단
        if (string.IsNullOrEmpty(token) || token.Any(char.IsWhiteSpace))
        {
            _logger.LogWarning("AuthCheck failed: missing or invalid whitespace token. Path={Path}", path);
            var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "인증 토큰이 필요합니다.", "401", context.HttpContext.RequestAborted);
            context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
            return;
        }

        var userId = await ResolveUserIdFromBodyAsync(context);
        if (!string.IsNullOrEmpty(userId) && userId.Any(char.IsWhiteSpace))
        {
            _logger.LogWarning("AuthCheck failed: userId contains whitespace. Path={Path}", path);
            var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "유효하지 않은 사용자 정보입니다.", "401", context.HttpContext.RequestAborted);
            context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
            return;
        }

        var cacheKey = $"AUTH_OK_{token}_{clientIp}";
        if (_cache.TryGetValue(cacheKey, out CachedAuthEntry? cached) && cached is not null && !string.IsNullOrEmpty(cached.UserId))
        {
            if (!string.IsNullOrEmpty(userId) && !string.Equals(cached.UserId, userId, StringComparison.Ordinal))
            {
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "토큰 소유자와 요청 사용자 정보가 일치하지 않습니다.", "401", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
                return;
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
            var jsonContent = JsonSerializer.Serialize(new ValidateRequest { user = userId });
            req.Content = new StringContent(jsonContent, Encoding.UTF8, "application/json");
            req.Headers.Add(_opt.HeaderName, token);

            if (!string.IsNullOrWhiteSpace(_opt.InternalKey))
            {
                req.Headers.Add(_opt.InternalKeyHeaderName, _opt.InternalKey);
            }
            if (!string.IsNullOrWhiteSpace(clientIp))
            {
                req.Headers.Add(_opt.ClientIpHeaderName, clientIp);
            }

            using var res = await client.SendAsync(req, context.HttpContext.RequestAborted);

            if (!res.IsSuccessStatusCode)
            {
                _logger.LogWarning("AuthCheck failed: rejected by AuthCore. Path={Path} Status={StatusCode}", path, (int)res.StatusCode);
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
                _logger.LogWarning("AuthCheck failed: validate response parse error. Path={Path}", path);
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Unauthorized, "인증 응답 파싱에 실패했습니다.", "401", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Unauthorized, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
                return;
            }

            if (resModel is null || resModel.success != ErrorCodes.Success || resModel.resultjson is null || !resModel.resultjson.valid)
            {
                string failCode = (resModel is not null && !string.IsNullOrWhiteSpace(resModel.success) && resModel.success != ErrorCodes.Success)
                    ? resModel.success.Trim()
                    : ErrorCodes.Unauthorized;
                string defaultMsg = failCode == ErrorCodes.ExternalAccessRestricted
                    ? "비정상적 접속을 제한 합니다."
                    : "인증 검증 실패: 유효하지 않은 토큰입니다.";

                _logger.LogWarning("AuthCheck failed: validate rejected. Path={Path} Code={Code} Message={Message}", path, failCode, resModel?.message ?? "(none)");
                var errText = await _errService.GetErrorTextAsync(failCode, defaultMsg, "401", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(failCode, errText, StatusCodes.Status401Unauthorized, context.HttpContext.TraceIdentifier);
                return;
            }

            var resolvedUserId = string.IsNullOrWhiteSpace(resModel.resultjson.userId)
                ? userId
                : resModel.resultjson.userId.Trim();
            var groupCode = resModel.resultjson.groupCode?.Trim() ?? string.Empty;
            var groupPosition = resModel.resultjson.groupPosition?.Trim() ?? string.Empty;

            // 고객 계정(99999999%)의 사내 전용 API 접근 차단
            if (!_opt.AllowCustomerGroup && groupCode.StartsWith(CustomerGroupPrefix, StringComparison.Ordinal))
            {
                _logger.LogWarning("AuthCheck blocked customer account on internal API. User={User} GroupCode={GroupCode} Path={Path}", resolvedUserId, groupCode, path);
                var errText = await _errService.GetErrorTextAsync(ErrorCodes.Forbidden, "고객 계정은 해당 서비스에 접근할 수 없습니다.", "403", context.HttpContext.RequestAborted);
                context.Result = BuildErrorResult(ErrorCodes.Forbidden, errText, StatusCodes.Status403Forbidden, context.HttpContext.TraceIdentifier);
                return;
            }

            ApplyAuthenticatedContext(context.HttpContext, resolvedUserId, groupCode, groupPosition);

            if (!string.IsNullOrWhiteSpace(resolvedUserId))
            {
                _cache.Set(
                    cacheKey,
                    new CachedAuthEntry(resolvedUserId, groupCode, groupPosition),
                    TimeSpan.FromSeconds(Math.Max(1, _opt.CacheSeconds)));
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "AuthCheck exception on path={Path}", path);
            var errText = await _errService.GetErrorTextAsync(ErrorCodes.InternalServerError, "인증 서비스 연동 중 오류가 발생했습니다.", "500", context.HttpContext.RequestAborted);
            context.Result = BuildErrorResult(ErrorCodes.InternalServerError, errText, StatusCodes.Status500InternalServerError, context.HttpContext.TraceIdentifier);
        }
    }

    public static string ExtractToken(HttpRequest request, string headerName)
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
        return string.Empty;
    }

    private static JsonResult BuildErrorResult(string errorCode, string message, int statusCode, string? requestId)
        => new(ApiResponse.Error(errorCode, message, requestId)) { StatusCode = statusCode };

    private static void ApplyAuthenticatedContext(HttpContext context, string userId, string groupCode, string groupPosition)
    {
        context.Items[HttpContextKeys.UserId] = userId;
        context.Items[HttpContextKeys.GroupCode] = groupCode;
        context.Items[HttpContextKeys.GroupPosition] = groupPosition;

        if (!string.IsNullOrWhiteSpace(userId))
        {
            var resolved = userId.Trim();
            context.Items[HttpContextKeys.BodyUserKey] = resolved;
            context.Items[HttpContextKeys.BodyUserId] = Guid.TryParse(resolved, out var guid)
                ? guid
                : DeriveGuid(resolved);
        }
    }

    private static async Task<string> ResolveUserIdFromBodyAsync(AuthorizationFilterContext context)
    {
        if (!HttpMethods.IsPost(context.HttpContext.Request.Method))
            return string.Empty;

        if (context.HttpContext.Request.HasFormContentType)
        {
            try
            {
                var form = context.HttpContext.Request.Form;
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
                // ignore malformed form
            }
        }

        try
        {
            context.HttpContext.Request.EnableBuffering();
            context.HttpContext.Request.Body.Position = 0;
            using var reader = new StreamReader(context.HttpContext.Request.Body, Encoding.UTF8, false, 1024, true);
            var body = await reader.ReadToEndAsync(context.HttpContext.RequestAborted);
            context.HttpContext.Request.Body.Position = 0;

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
        var bytes = MD5.HashData(Encoding.UTF8.GetBytes(value));
        return new Guid(bytes);
    }
}
