namespace CoreApi.Infrastructure;

public class AuthOptions
{
    public string AuthCoreBaseUrl { get; set; } = "";
    public string ValidatePath { get; set; } = "login/token/validate";
    public string HeaderName { get; set; } = "X-Auth-Token";
    public int CacheSeconds { get; set; } = 30;

    /// <summary>
    /// 개발 환경(IsDevelopment) 단독 테스트용 인증 비활성화 여부 (운영 환경에서는 true로 설정되어도 강제 무시됨).
    /// </summary>
    public bool DisableAuth { get; set; } = false;
    public string DefaultDevUserId { get; set; } = "syhong";

    /// <summary>S2S(Backend -> AuthCore 및 내부 API) 호출 보호용 내부 키 (HTTP Header 전용)</summary>
    public string? InternalKey { get; set; }
    public string InternalKeyHeaderName { get; set; } = "X-Internal-Key";

    /// <summary>실제 방문객(브라우저) IP를 AuthCore 및 하위 내부 API에 전달하는 헤더명</summary>
    public string ClientIpHeaderName { get; set; } = "X-Client-IP";

    /// <summary>
    /// 외부 고객 계정(groupcode '99999999%' 접두사) 접근 허용 여부.
    /// 사내 전용 서비스는 false(기본값 -> 403 차단).
    /// </summary>
    public bool AllowCustomerGroup { get; set; } = false;

    /// <summary>인증 전 요청 Body에서 레거시 user 필드를 스캔할 최대 바이트 상한 (Pre-Auth Memory DoS 방어, 기본 64KB)</summary>
    public int MaxPreAuthBodyScanBytes { get; set; } = 65_536;

    /// <summary>신뢰된 리버스 프록시 IP 목록 (미지정 또는 Audit 모드 시 기존 사설 대역 호환 유지)</summary>
    public string[] TrustedProxyIps { get; set; } = Array.Empty<string>();

    /// <summary>프록시 헤더(X-Forwarded-For) 검증 모드: "Audit"(기본, 로그만 기록) | "Enforce"(등록된 프록시만 신뢰)</summary>
    public string ProxyCheckMode { get; set; } = "Audit";

    /// <summary>미등록 에러코드 DB 자동 INSERT 허용 여부 (기본 true)</summary>
    public bool AutoInsertMissingErrorCode { get; set; } = true;
}

public class SecurityOptions
{
    /// <summary>전역 최대 요청 본문 크기 (기본 10MB = 10,485,760 bytes, 0 이하 시 Kestrel 기본값 유지)</summary>
    public long MaxRequestBodySizeBytes { get; set; } = 10_485_760;

    /// <summary>운영 환경에서 Cors:AllowedOrigins가 비어 있을 때 전체 Origin 임시 허용 비상 스위치 (기본 false)</summary>
    public bool AllowAnyOriginFallback { get; set; } = false;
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
