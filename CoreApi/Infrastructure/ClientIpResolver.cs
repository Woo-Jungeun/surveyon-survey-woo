using System.Net;

namespace CoreApi.Infrastructure;

/// <summary>
/// 외부망/사내 리버스 프록시(IIS/Nginx) 환경에서 실제 방문객(브라우저) IP를 역추적하는 공통 유틸리티.
/// - Auth:TrustedProxyIps 및 Auth:ProxyCheckMode("Audit" | "Enforce") 스위치를 지원하여
///   운영 무중단 호환성을 유지하면서 X-Forwarded-For 위조를 단계적으로 차단합니다.
/// </summary>
public static class ClientIpResolver
{
    public static string Resolve(HttpContext httpContext)
        => Resolve(httpContext, trustedProxyIps: null, proxyCheckMode: "Audit", logger: null);

    public static string Resolve(
        HttpContext httpContext,
        IReadOnlyCollection<string>? trustedProxyIps,
        string? proxyCheckMode = "Audit",
        ILogger? logger = null)
    {
        var remote = httpContext.Connection.RemoteIpAddress;
        if (remote != null && remote.IsIPv4MappedToIPv6)
        {
            remote = remote.MapToIPv4();
        }

        if (remote != null && IsPrivateOrLoopback(remote))
        {
            bool hasForwardedHeader =
                httpContext.Request.Headers.ContainsKey("X-Forwarded-For") ||
                httpContext.Request.Headers.ContainsKey("X-Real-IP");

            if (hasForwardedHeader && !IPAddress.IsLoopback(remote) && trustedProxyIps is { Count: > 0 })
            {
                string remoteText = remote.ToString();
                bool isTrustedProxy = trustedProxyIps.Any(ip =>
                    string.Equals(ip?.Trim(), remoteText, StringComparison.OrdinalIgnoreCase));

                if (!isTrustedProxy)
                {
                    if (string.Equals(proxyCheckMode, "Enforce", StringComparison.OrdinalIgnoreCase))
                    {
                        logger?.LogWarning(
                            "Blocked untrusted proxy header (Enforce): RemoteIp={RemoteIp} is not in TrustedProxyIps.",
                            remoteText);
                        return remoteText;
                    }

                    logger?.LogWarning(
                        "Untrusted private IP supplied X-Forwarded-For (Audit): RemoteIp={RemoteIp}. Register in Auth:TrustedProxyIps before switching ProxyCheckMode to Enforce.",
                        remoteText);
                }
            }

            var xff = httpContext.Request.Headers["X-Forwarded-For"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(xff))
            {
                var parts = xff.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                // 우측(프록시 최근접)에서 좌측으로 탐색하며 첫 번째 공인(비사설) IP를 신뢰
                for (int i = parts.Length - 1; i >= 0; i--)
                {
                    if (TryParseCleanIp(parts[i], out var ip) && ip != null && !IsPrivateOrLoopback(ip))
                    {
                        return ip.ToString();
                    }
                }
                if (parts.Length > 0 && TryParseCleanIp(parts[0], out var firstIp) && firstIp != null)
                {
                    return firstIp.ToString();
                }
            }

            var xRealIp = httpContext.Request.Headers["X-Real-IP"].FirstOrDefault();
            if (!string.IsNullOrWhiteSpace(xRealIp) && TryParseCleanIp(xRealIp, out var realIp) && realIp != null)
            {
                return realIp.ToString();
            }
        }

        return remote?.ToString() ?? string.Empty;
    }

    public static bool IsLoopbackIp(string? ip)
    {
        if (string.IsNullOrWhiteSpace(ip)) return false;
        if (ip == "127.0.0.1" || ip == "::1" || ip.Equals("localhost", StringComparison.OrdinalIgnoreCase))
            return true;
        return IPAddress.TryParse(ip, out var parsed) && IPAddress.IsLoopback(parsed);
    }

    public static bool IsPrivateOrLoopback(IPAddress ip)
    {
        if (IPAddress.IsLoopback(ip)) return true;
        var bytes = ip.GetAddressBytes();
        if (bytes.Length == 4)
        {
            if (bytes[0] == 10) return true;
            if (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) return true;
            if (bytes[0] == 192 && bytes[1] == 168) return true;
        }
        return false;
    }

    public static bool TryParseCleanIp(string raw, out IPAddress? parsed)
    {
        parsed = null;
        string token = raw.Trim();
        if (token.Count(c => c == ':') == 1 && token.Contains('.'))
        {
            token = token.Substring(0, token.IndexOf(':'));
        }
        else if (token.StartsWith("[") && token.Contains("]"))
        {
            token = token.Substring(1, token.IndexOf(']') - 1);
        }

        if (IPAddress.TryParse(token, out var addr))
        {
            parsed = addr.IsIPv4MappedToIPv6 ? addr.MapToIPv4() : addr;
            return true;
        }
        return false;
    }
}
