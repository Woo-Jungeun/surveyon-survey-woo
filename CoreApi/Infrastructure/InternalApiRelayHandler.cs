using Microsoft.Extensions.Options;

namespace CoreApi.Infrastructure;

/// <summary>
/// 타 내부 파트 API(예: 제작(자동) /api/build-auto/*, 안내문 API 등) 재호출 시
/// 실제 브라우저 방문객 IP(X-Client-IP), 사용자 인증 토큰(X-Auth-Token), 서버 전용 S2S 키(X-Internal-Key)를
/// 누락 없이 자동 릴레이하여 하위 서버의 IP 오인(402 차단)을 방지하는 공통 핸들러.
/// </summary>
public class InternalApiRelayHandler : DelegatingHandler
{
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly AuthOptions _opt;

    public InternalApiRelayHandler(
        IHttpContextAccessor httpContextAccessor,
        IOptions<AuthOptions> opt)
    {
        _httpContextAccessor = httpContextAccessor;
        _opt = opt.Value;
    }

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var httpContext = _httpContextAccessor.HttpContext;
        if (httpContext is not null)
        {
            // 1) 실사용자 브라우저 IP 그대로 릴레이 (로컬 루프백 제외 — 웹서버 IP 오인 402 및 루프백 704 불일치 방지)
            var clientIp = httpContext.Items[HttpContextKeys.ClientIp]?.ToString()
                           ?? ClientIpResolver.Resolve(httpContext, _opt.TrustedProxyIps, _opt.ProxyCheckMode);
            if (!string.IsNullOrWhiteSpace(clientIp) &&
                !ClientIpResolver.IsLoopbackIp(clientIp) &&
                !request.Headers.Contains(_opt.ClientIpHeaderName))
            {
                request.Headers.TryAddWithoutValidation(_opt.ClientIpHeaderName, clientIp);
            }

            // 2) 사용자 인증 토큰 릴레이
            var token = AuthCheckFilter.ExtractToken(httpContext.Request, _opt.HeaderName);
            if (!string.IsNullOrWhiteSpace(token) && !request.Headers.Contains(_opt.HeaderName))
            {
                request.Headers.TryAddWithoutValidation(_opt.HeaderName, token);
            }
        }

        // 3) S2S 내부 키는 반드시 HTTP Header로만 전송 (쿼리스트링 노출 절대 금지)
        if (!string.IsNullOrWhiteSpace(_opt.InternalKey) && !request.Headers.Contains(_opt.InternalKeyHeaderName))
        {
            request.Headers.TryAddWithoutValidation(_opt.InternalKeyHeaderName, _opt.InternalKey);
        }

        return base.SendAsync(request, cancellationToken);
    }
}

