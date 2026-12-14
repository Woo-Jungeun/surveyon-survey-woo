namespace CoreApi.Infrastructure;

/// <summary>
/// HttpContext.Items 키 및 인증 클레임 상수의 단일 진입점.
/// AuthCheckFilter, BaseApiController, AccessControlService 등에서 raw string 중복을 방지합니다.
/// </summary>
public static class HttpContextKeys
{
    /// <summary>AuthCheckFilter가 중앙 인증 서버 검증 후 확정 저장하는 사용자 ID (IDOR 방어 최우선 기준).</summary>
    public const string UserId = "UserId";

    /// <summary>AuthCheckFilter가 검증 응답에서 저장하는 그룹코드 (예: 마스터 '12345678', 외부고객 '99999999%').</summary>
    public const string GroupCode = "GroupCode";

    /// <summary>AuthCheckFilter가 검증 응답에서 저장하는 직위/직급 코드.</summary>
    public const string GroupPosition = "GroupPosition";

    /// <summary>요청 본문(JSON/Form)에서 추출된 사용자 키(string).</summary>
    public const string BodyUserKey = "BodyUserKey";

    /// <summary>요청 본문(JSON/Form)에서 파생된 사용자 GUID.</summary>
    public const string BodyUserId = "BodyUserId";

    /// <summary>실제 클라이언트(브라우저) IP 주소.</summary>
    public const string ClientIp = "ClientIp";
}
