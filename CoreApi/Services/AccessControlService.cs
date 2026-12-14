using Microsoft.Extensions.Caching.Memory;
using Npgsql;

namespace CoreApi.Services;

/// <summary>
/// 설문온 표준 접근권한 판별 서비스 인터페이스.
/// - 마스터 계정(onmaster / groupcode='12345678') 전체 권한 부여
/// - 외부 고객 계정(groupcode '99999999%' 접두사) 판별
/// </summary>
public interface IAccessControlService
{
    Task<bool> IsMasterAccountAsync(string? userId, string? groupCode = null, CancellationToken ct = default);
    Task<bool> IsExternalCustomerAsync(string? userId, string? groupCode = null, CancellationToken ct = default);
    Task<string?> ResolveGroupCodeAsync(string? userId, CancellationToken ct = default);
}

public class AccessControlService : IAccessControlService
{
    public const string MasterUserId = "onmaster";
    public const string MasterGroupCode = "12345678";
    public const string CustomerGroupPrefix = "99999999";

    public static readonly IReadOnlySet<string> ExternalCustomerGroupCodes =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "999999991",
            "999999997",
            "999999999",
        };

    private readonly IConfiguration? _configuration;
    private readonly IMemoryCache? _cache;
    private readonly ILogger<AccessControlService>? _logger;
    private readonly Func<string, CancellationToken, Task<string?>>? _groupCodeResolver;

    public AccessControlService(
        IConfiguration configuration,
        IMemoryCache cache,
        ILogger<AccessControlService> logger)
    {
        _configuration = configuration;
        _cache = cache;
        _logger = logger;
    }

    private AccessControlService(
        Func<string, CancellationToken, Task<string?>> groupCodeResolver,
        IMemoryCache? cache)
    {
        _groupCodeResolver = groupCodeResolver;
        _cache = cache;
    }

    public static AccessControlService CreateWithGroupCodeResolver(
        Func<string, CancellationToken, Task<string?>> groupCodeResolver,
        IMemoryCache? cache = null)
        => new(groupCodeResolver, cache);

    public static bool IsMasterUserId(string? userId)
        => string.Equals(userId?.Trim(), MasterUserId, StringComparison.Ordinal);

    public static bool IsMasterGroupCode(string? groupCode)
        => string.Equals(groupCode?.Trim(), MasterGroupCode, StringComparison.Ordinal);

    public static bool IsExternalCustomerGroupCode(string? groupCode)
    {
        var trimmed = groupCode?.Trim();
        if (string.IsNullOrWhiteSpace(trimmed)) return false;
        return ExternalCustomerGroupCodes.Contains(trimmed)
            || trimmed.StartsWith(CustomerGroupPrefix, StringComparison.Ordinal);
    }

    public async Task<bool> IsMasterAccountAsync(string? userId, string? groupCode = null, CancellationToken ct = default)
    {
        if (IsMasterUserId(userId) || IsMasterGroupCode(groupCode))
            return true;

        if (!string.IsNullOrWhiteSpace(groupCode))
            return false;

        var resolvedGroupCode = await ResolveGroupCodeAsync(userId, ct);
        return IsMasterGroupCode(resolvedGroupCode);
    }

    public async Task<bool> IsExternalCustomerAsync(string? userId, string? groupCode = null, CancellationToken ct = default)
    {
        if (IsMasterUserId(userId) || IsMasterGroupCode(groupCode))
            return false;

        var effectiveGroupCode = !string.IsNullOrWhiteSpace(groupCode)
            ? groupCode.Trim()
            : await ResolveGroupCodeAsync(userId, ct);

        if (IsMasterGroupCode(effectiveGroupCode))
            return false;

        return IsExternalCustomerGroupCode(effectiveGroupCode);
    }

    public async Task<string?> ResolveGroupCodeAsync(string? userId, CancellationToken ct = default)
    {
        var lower = userId?.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(lower))
            return null;

        var cacheKey = $"PRO_LOGIN_GROUPCODE_{lower}";
        if (_cache is not null && _cache.TryGetValue(cacheKey, out string? cached))
        {
            return cached;
        }

        string? resolved = null;
        if (_groupCodeResolver is not null)
        {
            resolved = await _groupCodeResolver(lower, ct);
        }
        else
        {
            var connStr = _configuration?.GetConnectionString("PostgresHO");
            if (!string.IsNullOrWhiteSpace(connStr))
            {
                try
                {
                    await using var conn = new NpgsqlConnection(connStr);
                    await conn.OpenAsync(ct);
                    const string sql = "SELECT groupcode FROM public.pro_login WHERE lower(trim(userid)) = @userid LIMIT 1;";
                    await using var cmd = new NpgsqlCommand(sql, conn);
                    cmd.Parameters.AddWithValue("userid", lower);
                    var scalar = await cmd.ExecuteScalarAsync(ct);
                    resolved = scalar is null || scalar is DBNull
                        ? string.Empty
                        : scalar.ToString()?.Trim() ?? string.Empty;
                }
                catch (Exception ex)
                {
                    _logger?.LogWarning(ex, "Failed to query pro_login.groupcode for user={User}", lower);
                    return null;
                }
            }
        }

        if (resolved is not null && _cache is not null)
        {
            _cache.Set(cacheKey, resolved, TimeSpan.FromMinutes(10));
        }

        return resolved;
    }
}
