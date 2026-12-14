using Microsoft.AspNetCore.Mvc;
using CoreApi.Common;
using CoreApi.Services;

namespace CoreApi.Controllers;

/// <summary>
/// BaseApiController를 상속받아 AuthCheckFilter 통과 후 비즈니스 로직만 작성하는 신규 API 표준 템플릿.
/// - IAccessControlService를 통해 마스터 계정 전체 권한 부여 및 외부 고객 분기 패턴을 제공합니다.
/// - ErrorCodeService를 통해 HOpen.public.pro_error_code 기반 에러 메시지를 자동 조회/등록합니다.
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

        var isMaster = IsMasterAccount || await _accessControl.IsMasterAccountAsync(CurrentUserId, CurrentGroupCode, ct);

        _logger.LogInformation("[NewController.Execute] User={UserId}, GroupCode={GroupCode}, IsMaster={IsMaster}, Action={Action}",
            CurrentUserId, CurrentGroupCode, isMaster, request.Action);

        // 마스터 계정(isMaster == true)은 프로젝트/메뉴/리소스 권한 체크 없이 전체 접근 허용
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
    public string Action { get; set; } = string.Empty;
    public object? Data { get; set; }
}
