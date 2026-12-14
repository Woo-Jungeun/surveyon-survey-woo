namespace CoreApi.Infrastructure;

public class AuthOptions
{
    public string AuthCoreBaseUrl { get; set; } = "";
    public string ValidatePath { get; set; } = "login/token/validate";
    public string HeaderName { get; set; } = "X-Auth-Token";
    public int CacheSeconds { get; set; } = 30;

    /// <summary>
    /// 개발 환경 단독 테스트용 인증 비활성화 여부 (운영에서는 반드시 false 유지).
    /// true일 때 X-Dev-User 헤더(미지정 시 DefaultDevUserId)로 페르소나 전환 테스트가 가능합니다.
    /// </summary>
    public bool DisableAuth { get; set; } = false;
    public string DefaultDevUserId { get; set; } = "syhong";

    /// <summary>S2S(Backend -> AuthCore) 호출 보호용 내부 키</summary>
    public string? InternalKey { get; set; }
    public string InternalKeyHeaderName { get; set; } = "X-Internal-Key";

    /// <summary>실제 방문객(브라우저) IP를 AuthCore에 전달하는 헤더명</summary>
    public string ClientIpHeaderName { get; set; } = "X-Client-IP";

    /// <summary>
    /// 외부 고객 계정(groupcode '99999999%' 접두사) 접근 허용 여부.
    /// 사내 전용 서비스는 false(기본값), 고객 공개 메뉴는 true로 설정하고 IAccessControlService로 세분 제어합니다.
    /// </summary>
    public bool AllowCustomerGroup { get; set; } = false;
}

public class ValidateRequest
{
    public string user { get; set; } = "";
}

public class AuthValidationResultJson
{
    public bool valid { get; set; }
    public string userId { get; set; } = "";
    public string groupCode { get; set; } = "";
    public string groupPosition { get; set; } = "";
}

public class AuthValidationResponse
{
    public string success { get; set; } = "";
    public string message { get; set; } = "";
    public AuthValidationResultJson? resultjson { get; set; }
}
