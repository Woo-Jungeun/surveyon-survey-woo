using Microsoft.AspNetCore.Mvc;
using CoreApi.Common;
using CoreApi.Services;

namespace CoreApi.Controllers;

/// <summary>
/// BaseApiController를 상속받아 AuthCheckFilter 통과 후 비즈니스 로직만 작성하는 신규 API 표준 템플릿.
/// - 요청 DTO의 user 필드는 프론트 하위 호환을 위해 그대로 수용하되, 실행 주체는 검증된 CurrentUserId로 강제 Override합니다.
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class NewController : BaseApiController
{
    private readonly IAccessControlService _accessControl;
    private readonly ErrorCodeService _errService;
    private readonly ILogger<NewController> _logger;

    public NewController(
        IAccessControlService accessControl,
        ErrorCodeService errService,
        ILogger<NewController> logger)
    {
        _accessControl = accessControl;
        _errService = errService;
        _logger = logger;
    }

    /// <summary>
    /// 현재 로그인 사용자 정보, 마스터 여부, 클라이언트 IP 확인용 기본 엔드포인트 (GET /api/new/me)
    /// </summary>
    [HttpGet("me")]
    public async Task<IActionResult> GetCurrentUser(CancellationToken ct)
    {
        var isMaster = IsMasterAccount || await _accessControl.IsMasterAccountAsync(CurrentUserId, CurrentGroupCode, ct);
        var isCustomer = !isMaster && (IsCustomerAccount || await _accessControl.IsExternalCustomerAsync(CurrentUserId, CurrentGroupCode, ct));

        return OkResponse(new
        {
            userId = CurrentUserId,
            groupCode = CurrentGroupCode,
            groupPosition = CurrentGroupPosition,
            clientIp = CurrentClientIp,
            isMaster,
            isCustomer,
            showMenu = isMaster ? "ALL" : (isCustomer ? "CUSTOMER" : "INTERNAL")
        }, "인증 및 권한 확인이 완료되었습니다.");
    }

    /// <summary>
    /// 신규 비즈니스 로직 처리 예시 엔드포인트 (POST /api/new/execute)
    /// </summary>
    [HttpPost("execute")]
    public async Task<IActionResult> Execute([FromBody] NewExecuteRequest? request, CancellationToken ct)
    {
        if (request is null || string.IsNullOrWhiteSpace(request.Action))
        {
            var errMsg = await _errService.GetErrorTextAsync(ErrorCodes.BadRequest, "필수 요청값(action)이 누락되었습니다.", "400", ct);
            return BadRequestResponse(errMsg);
        }

        // 프론트 하위 호환 + IDOR 방어: DTO의 user 필드는 에러 없이 수용하되 서버 내부에서는 검증된 CurrentUserId로 덮어쓰기(Override)
        request.User = CurrentUserId;

        var isMaster = IsMasterAccount || await _accessControl.IsMasterAccountAsync(CurrentUserId, CurrentGroupCode, ct);
        var safeAction = SanitizeLogValue(request.Action);

        _logger.LogInformation(
            "[NewController.Execute] User={UserId}, GroupCode={GroupCode}, IsMaster={IsMaster}, Action={Action}",
            SanitizeLogValue(CurrentUserId),
            SanitizeLogValue(CurrentGroupCode),
            isMaster,
            safeAction);

        var result = new
        {
            executedBy = CurrentUserId,
            groupCode = CurrentGroupCode,
            isMaster,
            action = request.Action,
            payload = request.Data
        };

        return OkResponse(result, "정상 처리되었습니다.");
    }
}

public class NewExecuteRequest
{
    /// <summary>프론트 하위 호환 수신용 필드 (서버 내부에서 검증된 토큰 UserId로 항상 Override됨)</summary>
    public string? User { get; set; }
    public string Action { get; set; } = string.Empty;
    public object? Data { get; set; }
}
