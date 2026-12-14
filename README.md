# 🚀 설문온 NewProject — 신규 담당자 표준 코어 API & Web UI 템플릿 (v2.0)

본 프로젝트는 **`HSRTapi`에 최근 반영된 설문온 공통 보안·인증·권한·에러코드 표준**을 이식하여 구축된 백엔드(.NET 8 WebAPI) 및 프론트엔드(Vite + React + TypeScript + Tailwind CSS) 스타터 환경소스입니다.

신규 메뉴 또는 신규 모듈 담당자는 별도 인프라 구축 없이 본 템플릿을 복사해 즉시 비즈니스 기능 개발을 시작할 수 있습니다.

---

## 📁 프로젝트 구조

```
(260804)설문온_NewProject\
├── .gitignore                                 # 민감 설정(appsettings*.json) 및 빌드 산출물 제외
├── README.md                                  # 신규 담당자 온보딩 및 표준 개발 가이드
├── CoreApi\                                   # [.NET 8 WebAPI 백엔드]
│   ├── Program.cs                             # AuthCore(10s), CORS(AllowCredentials), 압축, Swagger(이중 헤더)
│   ├── web.config                             # IIS 운영 배포 표준 설정 (AspNetCoreModuleV2)
│   ├── Properties\launchSettings.json         # 로컬 개발 프로파일 (http://localhost:5000)
│   ├── appsettings.example.json               # 공통 설정 템플릿 (복사하여 appsettings.json 생성)
│   ├── appsettings.Development.example.json   # 개발 설정 템플릿 (https://stest.hrc.kr/APIs/p/)
│   ├── appsettings.Production.example.json    # 운영 설정 템플릿 (https://s.hrc.kr/APIs/p/)
│   ├── Common\
│   │   ├── ApiResponse.cs                     # 설문온 공통 응답 봉투 { success, message, resultjson, request_id }
│   │   └── ErrorCodes.cs                      # 공통 에러코드 상수 (777, 400, 401, 402, 403, 404, 500)
│   ├── Infrastructure\
│   │   ├── HttpContextKeys.cs                 # HttpContext.Items 키 단일 진입점
│   │   ├── ClientIpResolver.cs                # 프록시(X-Forwarded-For / X-Real-IP) 실제 IP 역추적 유틸
│   │   ├── AuthOption.cs                      # Auth / InternalAuth 바인딩 모델
│   │   ├── AuthCheckFilter.cs                 # 중앙 토큰 인증 필터 (Header/Bearer/Cookie + IP + 고객그룹 제어)
│   │   └── GlobalExceptionMiddleware.cs       # 전역 예외 처리 (클라이언트 취소 499, pro_error_code 매핑)
│   ├── Services\
│   │   ├── AccessControlService.cs            # 마스터(onmaster/12345678) 전체 권한 + 외부 고객 판별 (pro_login 폴백)
│   │   └── ErrorCodeService.cs                # HOpen.public.pro_error_code 조회 및 미등록 코드 안전 자동 INSERT
│   ├── Data\
│   │   ├── AppDbContext.cs                    # 신규 서비스 전용 EF Core DbContext
│   │   ├── PostgresHoDbContext.cs             # PostgresHO(HOpen) DbContext
│   │   └── Entities\                          # BaseEntity.cs, ProErrorCode.cs
│   └── Controllers\
│       ├── BaseApiController.cs               # 모든 API 컨트롤러 부모 (ResolveUserKey, IsMasterAccount, 응답 헬퍼)
│       └── NewController.cs                   # 신규 기능 개발 표준 샘플 (/api/new/me, /api/new/execute)
├── CoreApi.Tests\                             # [xUnit 핵심 인증·외부망·마스터·에러코드 자동화 테스트]
│   └── StandardCoreTests.cs
└── WebUI\                                     # [Vite + React + TS + Tailwind CSS 프론트엔드]
    ├── src\api\client.ts                      # Cookie/localStorage 토큰 자동 복구, X-Auth-Token/Bearer 주입, 401/402/403 처리
    └── src\App.tsx                            # /api/new/me 권한·마스터 뱃지 확인 및 /api/new/execute 샘플 UI
```

---

## 🔑 4대 핵심 표준 아키텍처

### 1. 로그인 토큰 인증 (`AuthCheckFilter` + `WebUI/src/api/client.ts`)
- **토큰 추출 우선순위**: `1) X-Auth-Token 헤더` → `2) Authorization: Bearer` → `3) Cookie["TOKEN"]` (설문온 최상단 호스트 연동 및 파일 다운로드 호환).
- **중앙 검증 (`AuthCore`)**:
  - 개발(`Development`): `https://stest.hrc.kr/APIs/p/login/token/validate`
  - 운영(`Production`): `https://s.hrc.kr/APIs/p/login/token/validate`
  - `HttpClient("AuthCore")` 타임아웃 `10초`, 검증 성공 결과 `(token + clientIp)` 기준 `30초` 메모리 캐시.
- **IDOR 사칭 방어**: `BaseApiController.ResolveUserKey()`는 요청 본문이 아닌 `AuthCheckFilter`가 검증 확정한 `HttpContext.Items["UserId"]`를 최우선으로 사용합니다.

### 2. 외부망 핸들링 (`ClientIpResolver` + CORS + 고객 그룹 제어)
- **실제 방문객 IP 역추적**: 리버스 프록시(IIS/Nginx) 경유 시 `X-Forwarded-For` → `X-Real-IP`에서 공인 IP를 추출해 `X-Client-IP` 헤더로 `AuthCore`에 전달합니다 (`AuthCheckFilter` 일괄 적용).
- **외부망 비정상 접속 제한 (`402`)**: `AuthCore`가 `402`를 반환하면 `pro_error_code` 메시지와 함께 차단하며, 프론트엔드에서 세션을 초기화합니다.
- **외부 고객 그룹 (`99999999%`) 제어**:
  - `Auth:AllowCustomerGroup` 기본값은 `false`(사내 전용, 고객 접근 시 `403` 차단).
  - 외부 고객도 사용하는 신규 메뉴라면 `true`로 변경하고, 각 기능에서 `IAccessControlService.IsExternalCustomerAsync()`로 세분 제어합니다.
- **CORS (`AllowFrontend`)**: 쿠키(`TOKEN`) 전송을 위해 `AllowCredentials()`를 지원하며, 운영 환경에서는 `Cors:AllowedOrigins` 화이트리스트를 적용합니다.

### 3. 마스터 아이디 전체 권한 부여 (`IAccessControlService` + `BaseApiController`)
- **마스터 판별 기준**: `userId == "onmaster"` 또는 `groupCode == "12345678"`.
- 토큰에 `groupCode`가 비어 있는 경우 `AccessControlService`가 `HOpen.public.pro_login` 테이블에서 `groupcode`를 조회(10분 캐시)해 마스터 여부를 최종 보장합니다.
- **신규 컨트롤러 작성 규칙**: `BaseApiController`를 상속받고, 모든 권한 체크 진입점에서 마스터를 최우선 통과시킵니다:
  ```csharp
  var isMaster = IsMasterAccount || await _accessControl.IsMasterAccountAsync(CurrentUserId, CurrentGroupCode, ct);
  if (isMaster) { /* 전체 권한 통과 */ }
  ```

### 4. 에러코드 자동 관리 (`ErrorCodeService` + `ApiResponse`)
- **설문온 공통 응답 봉투**:
  ```json
  {
    "success": "777",
    "message": "성공적으로 처리되었습니다.",
    "resultjson": { ... },
    "request_id": "0HN1..."
  }
  ```
- **`HOpen.public.pro_error_code` 연동**:
  - 에러 발생 시 `ErrorCodeService.GetErrorTextAsync(code, fallback, httpStatus)`가 DB의 `errortext`를 조회(10분 캐시)해 반환합니다.
  - **안전 자동 등록**: 기존 등록된 에러코드는 절대 수정하지 않으며, 미등록 신규 에러코드가 처음 발생했을 때만 `WHERE NOT EXISTS`로 안전하게 `INSERT`합니다.
- **전역 예외 미들웨어 (`GlobalExceptionMiddleware`)**: 브라우저 페이지 이동/새로고침에 의한 요청 취소(`OperationCanceledException`)는 500이 아닌 `499` 정상 취소로 처리합니다.

---

## 🛠️ 신규 담당자 5분 시작 가이드

### 1) 설정 파일 준비 (최초 1회)
```powershell
Copy-Item CoreApi\appsettings.example.json CoreApi\appsettings.json
Copy-Item CoreApi\appsettings.Development.example.json CoreApi\appsettings.Development.json
Copy-Item CoreApi\appsettings.Production.example.json CoreApi\appsettings.Production.json
```
> `appsettings.json`에 실제 `PostgresHO` 접속 문자열과 `InternalKey`를 입력합니다. (`.gitignore`에 의해 Git에 커밋되지 않습니다.)

### 2) 백엔드 실행 및 테스트
```powershell
# 자동화 테스트 실행
dotnet test CoreApi.Tests\CoreApi.Tests.csproj

# 개발 서버 실행 (http://localhost:5000 / Swagger: http://localhost:5000/swagger)
dotnet run --project CoreApi\CoreApi.csproj --launch-profile http
```
- **로컬 단독 개발 페르소나 테스트**: `appsettings.Development.json`에서 `Auth:DisableAuth`를 `true`로 켜면, 요청 헤더 `X-Dev-User: onmaster` (또는 일반 아이디)로 마스터/일반 권한 분기를 즉시 테스트할 수 있습니다.

### 3) 프론트엔드 실행
```powershell
cd WebUI
npm install
npm run dev
```
- 개발 서버: `http://localhost:5173` (`/api` 요청은 자동으로 `http://localhost:5000`으로 프록시)
