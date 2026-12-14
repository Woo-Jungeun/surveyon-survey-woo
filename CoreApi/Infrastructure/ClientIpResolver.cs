using System.Net;

namespace CoreApi.Infrastructure;

/// <summary>
/// 외부망/사내 리버스 프록시(IIS/Nginx) 환경에서 실제 방문객(브라우저) IP를 역추적하는 공통 유틸리티.
/// AuthCore(P 서버)의 내부 IP 검증(idno=1) 전달 및 인증 캐시 격리에 일관되게 사용합니다.
/// </summary>
public static class ClientIpResolver
{
    public static string Resolve(HttpContext httpContext)
    {
        var remote = httpContext.Connection.RemoteIpAddress;
        if (remote != null && remote.IsIPv4MappedToIPv6)
        {
            remote = remote.MapToIPv4();
        }

        // 로컬 루프백 또는 사설 리버스 프록시(IIS/Nginx) 경유 시 X-Forwarded-For / X-Real-IP 역추적
        if (remote != null && IsPrivateOrLoopback(remote))
        {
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
