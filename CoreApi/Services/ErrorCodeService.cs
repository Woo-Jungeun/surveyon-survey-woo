using Microsoft.Extensions.Caching.Memory;
using Npgsql;

namespace CoreApi.Services;

/// <summary>
/// HOpen.public.pro_error_code 테이블 기반 범용 에러 메시지 조회 및 안전 자동 등록 서비스 (HSRTapi 기준 정렬).
/// - 기존에 등록된 에러코드는 절대 수정/덮어쓰기하지 않습니다.
/// - 조회되지 않은 신규 에러코드가 들어올 경우에만 WHERE NOT EXISTS로 안전하게 INSERT 합니다.
/// </summary>
public class ErrorCodeService
{
    private readonly IConfiguration? _configuration;
    private readonly IMemoryCache _cache;
    private readonly ILogger<ErrorCodeService> _logger;
    private readonly Func<string, string, string?, CancellationToken, Task<string>>? _customResolver;

    public ErrorCodeService(
        IConfiguration configuration,
        IMemoryCache cache,
        ILogger<ErrorCodeService> logger)
    {
        _configuration = configuration;
        _cache = cache;
        _logger = logger;
    }

    private ErrorCodeService(
        IMemoryCache cache,
        ILogger<ErrorCodeService> logger,
        Func<string, string, string?, CancellationToken, Task<string>> customResolver)
    {
        _cache = cache;
        _logger = logger;
        _customResolver = customResolver;
    }

    public static ErrorCodeService CreateWithResolver(
        IMemoryCache cache,
        ILogger<ErrorCodeService> logger,
        Func<string, string, string?, CancellationToken, Task<string>> customResolver)
        => new(cache, logger, customResolver);

    public virtual async Task<string> GetErrorTextAsync(
        string errorCode,
        string? fallbackMessage = null,
        string? httpStatus = null,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(errorCode))
            return fallbackMessage ?? "오류가 발생했습니다.";

        var normalizedCode = errorCode.Trim();
        var defaultFallback = fallbackMessage ?? $"요청 처리 중 오류가 발생하였습니다. (Code: {normalizedCode})";

        if (_customResolver is not null)
        {
            return await _customResolver(normalizedCode, defaultFallback, httpStatus, ct);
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

            // 기존 행이 없을 때만 신규 INSERT (기존 에러코드는 절대 수정하지 않음)
            const string insertMissingSql = @"
                INSERT INTO public.pro_error_code (id, errorcode, errortext, errorcontent, http_status)
                SELECT COALESCE(MAX(id), 0) + 1, @code, @text, @content, @httpStatus
                FROM public.pro_error_code
                WHERE NOT EXISTS (
                    SELECT 1 FROM public.pro_error_code WHERE errorcode = @code
                );";
            await using (var insertCmd = new NpgsqlCommand(insertMissingSql, conn))
            {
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
}
