using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Npgsql;
using CoreApi.Infrastructure;

namespace CoreApi.Services;

/// <summary>
/// HOpen.public.pro_error_code 테이블 기반 범용 에러 메시지 조회 및 안전 자동 등록 서비스.
/// - 기존에 등록된 에러코드는 절대 수정/덮어쓰기하지 않습니다.
/// - 신규 자동 INSERT 시 에러코드 포맷 화이트리스트(^[A-Za-z0-9_-]{1,32}$) 및 길이 상한을 검증하여 DB 오염을 차단합니다.
/// </summary>
public partial class ErrorCodeService
{
    private const int MaxErrorMessageLength = 500;
    private static readonly Regex AllowedErrorCodeRegex = CreateAllowedErrorCodeRegex();

    private readonly IConfiguration? _configuration;
    private readonly IMemoryCache _cache;
    private readonly ILogger<ErrorCodeService> _logger;
    private readonly AuthOptions _authOptions;
    private readonly Func<string, string, string?, CancellationToken, Task<string>>? _customResolver;

    public ErrorCodeService(
        IConfiguration configuration,
        IMemoryCache cache,
        ILogger<ErrorCodeService> logger,
        IOptions<AuthOptions>? authOptions = null)
    {
        _configuration = configuration;
        _cache = cache;
        _logger = logger;
        _authOptions = authOptions?.Value ?? new AuthOptions();
    }

    private ErrorCodeService(
        IMemoryCache cache,
        ILogger<ErrorCodeService> logger,
        Func<string, string, string?, CancellationToken, Task<string>> customResolver)
    {
        _cache = cache;
        _logger = logger;
        _authOptions = new AuthOptions();
        _customResolver = customResolver;
    }

    public static ErrorCodeService CreateWithResolver(
        IMemoryCache cache,
        ILogger<ErrorCodeService> logger,
        Func<string, string, string?, CancellationToken, Task<string>> customResolver)
        => new(cache, logger, customResolver);

    public static bool IsValidErrorCodeFormat(string? code)
        => !string.IsNullOrWhiteSpace(code) && AllowedErrorCodeRegex.IsMatch(code.Trim());

    public virtual async Task<string> GetErrorTextAsync(
        string errorCode,
        string? fallbackMessage = null,
        string? httpStatus = null,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(errorCode))
            return fallbackMessage ?? "오류가 발생했습니다.";

        var normalizedCode = errorCode.Trim();
        var rawFallback = fallbackMessage ?? $"요청 처리 중 오류가 발생하였습니다. (Code: {normalizedCode})";
        var defaultFallback = rawFallback.Length > MaxErrorMessageLength
            ? rawFallback[..MaxErrorMessageLength]
            : rawFallback;

        if (_customResolver is not null)
        {
            return await _customResolver(normalizedCode, defaultFallback, httpStatus, ct);
        }

        // 비정형 에러코드는 캐시/DB 오염 방지를 위해 즉시 fallback 반환
        if (!IsValidErrorCodeFormat(normalizedCode))
        {
            _logger.LogWarning("Skipped pro_error_code DB lookup/insert due to invalid code format.");
            return defaultFallback;
        }

        var cacheKey = $"ERR_TEXT_{normalizedCode}";
        if (_cache.TryGetValue(cacheKey, out string? cachedText) && !string.IsNullOrWhiteSpace(cachedText))
        {
            return cachedText;
        }

        var connStr = _configuration?.GetConnectionString("PostgresHO");
        if (string.IsNullOrWhiteSpace(connStr))
        {
            _cache.Set(cacheKey, defaultFallback, TimeSpan.FromMinutes(1));
            return defaultFallback;
        }

        try
        {
            await using var conn = new NpgsqlConnection(connStr);
            await conn.OpenAsync(ct);

            const string selectSql = "SELECT errortext FROM public.pro_error_code WHERE errorcode = @code LIMIT 1;";
            await using (var selectCmd = new NpgsqlCommand(selectSql, conn))
            {
                selectCmd.Parameters.AddWithValue("code", normalizedCode);
                var scalar = await selectCmd.ExecuteScalarAsync(ct);
                if (scalar is not null && scalar is not DBNull)
                {
                    var existingText = scalar.ToString()?.Trim();
                    if (!string.IsNullOrWhiteSpace(existingText))
                    {
                        _cache.Set(cacheKey, existingText, TimeSpan.FromMinutes(10));
                        return existingText;
                    }
                }
            }

            if (_authOptions.AutoInsertMissingErrorCode)
            {
                const string insertMissingSql = @"
                    INSERT INTO public.pro_error_code (id, errorcode, errortext, errorcontent, http_status)
                    SELECT COALESCE(MAX(id), 0) + 1, @code, @text, @content, @httpStatus
                    FROM public.pro_error_code
                    WHERE NOT EXISTS (
                        SELECT 1 FROM public.pro_error_code WHERE errorcode = @code
                    );";
                await using var insertCmd = new NpgsqlCommand(insertMissingSql, conn);
                insertCmd.Parameters.AddWithValue("code", normalizedCode);
                insertCmd.Parameters.AddWithValue("text", defaultFallback);
                insertCmd.Parameters.AddWithValue("content", defaultFallback);
                insertCmd.Parameters.AddWithValue("httpStatus", string.IsNullOrWhiteSpace(httpStatus) ? "200" : httpStatus.Trim());
                await insertCmd.ExecuteNonQueryAsync(ct);
            }

            _cache.Set(cacheKey, defaultFallback, TimeSpan.FromMinutes(10));
            return defaultFallback;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to query or insert pro_error_code for code: {Code}", normalizedCode);
            _cache.Set(cacheKey, defaultFallback, TimeSpan.FromMinutes(1));
            return defaultFallback;
        }
    }

    [GeneratedRegex(@"^[A-Za-z0-9_-]{1,32}$", RegexOptions.CultureInvariant)]
    private static partial Regex CreateAllowedErrorCodeRegex();
}
