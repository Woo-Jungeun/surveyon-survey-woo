using Microsoft.AspNetCore.Mvc;
using CoreApi.Common;
using CoreApi.Infrastructure;
using CoreApi.Services;

namespace CoreApi.Controllers;

/// <summary>
/// AuthCheckFilter(P 서버 login/token/validate 연동) 통과 후 실행되는 모든 API 컨트롤러의 공통 부모 클래스.
/// - ResolveUserKey(): 오직 AuthCheckFilter가 확정한 HttpContext.Items["UserId"]만 신뢰(IDOR 원천 차단)
/// - IsMasterAccount / IsCustomerAccount: 마스터(groupcode='12345678' / onmaster) 및 외부 고객(99999999%) 판별
/// - OkResponse / ErrorResponse: 설문온 공통 ApiResponse({ success, message, resultjson, request_id }) 헬퍼
/// </summary>
public abstract class BaseApiController : ControllerBase
{
    protected const string MasterUserId = AccessControlService.MasterUserId;
    protected const string MasterGroupCode = AccessControlService.MasterGroupCode;

    protected string CurrentUserId => ResolveUserKey() ?? string.Empty;
    protected string CurrentGroupCode => HttpContext.Items[HttpContextKeys.GroupCode]?.ToString() ?? string.Empty;
    protected string CurrentGroupPosition => HttpContext.Items[HttpContextKeys.GroupPosition]?.ToString() ?? string.Empty;
    protected string CurrentClientIp => HttpContext.Items[HttpContextKeys.ClientIp]?.ToString() ?? ClientIpResolver.Resolve(HttpContext);

    /// <summary>
    /// 마스터 계정(groupcode = '12345678' 또는 onmaster) 여부.
    /// </summary>
    protected bool IsMasterAccount =>
        AccessControlService.IsMasterGroupCode(CurrentGroupCode) ||
        AccessControlService.IsMasterUserId(CurrentUserId);

    /// <summary>
    /// 외부 고객 계정(groupcode '99999999%' 접두사) 여부.
    /// </summary>
    protected bool IsCustomerAccount =>
        !IsMasterAccount && AccessControlService.IsExternalCustomerGroupCode(CurrentGroupCode);

    /// <summary>
    /// 요청에서 검증된 사용자 고유 키(문자열)를 추출합니다.
    /// 요청 Body/Query의 미검증 user 값은 신뢰하지 않으며, 오직 AuthCheckFilter 확정 UserId(또는 Identity.Name)만 반환합니다.
    /// </summary>
    protected string? ResolveUserKey()
    {
        if (HttpContext.Items.TryGetValue(HttpContextKeys.UserId, out var authUserId))
        {
            var val = authUserId?.ToString()?.Trim();
            if (!string.IsNullOrWhiteSpace(val)) return val;
        }

        var name = User?.Identity?.Name;
        return string.IsNullOrWhiteSpace(name) ? null : name.Trim();
    }

    /// <summary>로그 인젝션(Log Forging) 방지를 위해 사용자 입력 문자열의 개행 문자를 제거합니다.</summary>
    protected static string SanitizeLogValue(string? value)
        => string.IsNullOrEmpty(value) ? string.Empty : value.Replace("\r", "").Replace("\n", "");

    protected IActionResult OkResponse(object? data = null, string message = "성공적으로 처리되었습니다.")
        => Ok(ApiResponse.Ok(data, message, HttpContext.TraceIdentifier));

    protected IActionResult ErrorResponse(int statusCode, string message, string? errorCode = null)
    {
        var code = string.IsNullOrWhiteSpace(errorCode) ? ErrorCodes.FromStatusCode(statusCode) : errorCode.Trim();
        var payload = ApiResponse.Error(code, message, HttpContext.TraceIdentifier);
        return StatusCode(statusCode, payload);
    }

    protected IActionResult BadRequestResponse(string message = "잘못된 요청입니다.", string? errorCode = null)
        => ErrorResponse(StatusCodes.Status400BadRequest, message, errorCode ?? ErrorCodes.BadRequest);

    protected IActionResult UnauthorizedResponse(string message = "인증이 필요합니다.", string? errorCode = null)
        => ErrorResponse(StatusCodes.Status401Unauthorized, message, errorCode ?? ErrorCodes.Unauthorized);

    protected IActionResult ForbiddenResponse(string message = "권한이 없습니다.", string? errorCode = null)
        => ErrorResponse(StatusCodes.Status403Forbidden, message, errorCode ?? ErrorCodes.Forbidden);

    protected IActionResult NotFoundResponse(string message = "요청한 리소스를 찾을 수 없습니다.", string? errorCode = null)
        => ErrorResponse(StatusCodes.Status404NotFound, message, errorCode ?? ErrorCodes.NotFound);
}
