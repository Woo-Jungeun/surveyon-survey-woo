using System.IO.Compression;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.OpenApi.Models;
using CoreApi.Common;
using CoreApi.Data;
using CoreApi.Infrastructure;
using CoreApi.Services;

var builder = WebApplication.CreateBuilder(args);

// 0. Kestrel 보안 설정 (Server 헤더 제거 + 전역 MaxRequestBodySize 스위치 적용)
var maxBodyBytes = builder.Configuration.GetValue<long?>("Security:MaxRequestBodySizeBytes") ?? 10_485_760;
builder.WebHost.ConfigureKestrel(kestrel =>
{
    kestrel.AddServerHeader = false;
    if (maxBodyBytes > 0)
    {
        kestrel.Limits.MaxRequestBodySize = maxBodyBytes;
    }
});

// 1. AppSettings & Options 안전 바인딩 (Auth 우선, 비어 있는 항목만 InternalAuth 폴백 — 덮어쓰기 버그 방지)
builder.Services.Configure<AuthOptions>(builder.Configuration.GetSection("Auth"));
builder.Services.PostConfigure<AuthOptions>(opts =>
{
    var legacy = builder.Configuration.GetSection("InternalAuth");
    if (!legacy.Exists()) return;

    if (string.IsNullOrWhiteSpace(opts.AuthCoreBaseUrl))
        opts.AuthCoreBaseUrl = legacy["AuthCoreBaseUrl"] ?? opts.AuthCoreBaseUrl;
    if (string.IsNullOrWhiteSpace(opts.InternalKey))
        opts.InternalKey = legacy["InternalKey"];
    if (!string.IsNullOrWhiteSpace(legacy["InternalKeyHeaderName"]) && opts.InternalKeyHeaderName == "X-Internal-Key")
        opts.InternalKeyHeaderName = legacy["InternalKeyHeaderName"]!;
    if (!string.IsNullOrWhiteSpace(legacy["ClientIpHeaderName"]) && opts.ClientIpHeaderName == "X-Client-IP")
        opts.ClientIpHeaderName = legacy["ClientIpHeaderName"]!;
});

builder.Services.Configure<SecurityOptions>(builder.Configuration.GetSection("Security"));

// 2. Add DbContexts (비밀번호 하드코딩 금지 — ConnectionStrings에서 주입)
var pgConn = builder.Configuration.GetConnectionString("Postgres");
if (!string.IsNullOrWhiteSpace(pgConn))
{
    builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(pgConn));
}

var hoConn = builder.Configuration.GetConnectionString("PostgresHO");
if (!string.IsNullOrWhiteSpace(hoConn))
{
    builder.Services.AddDbContext<PostgresHoDbContext>(options => options.UseNpgsql(hoConn));
}

// 3. MemoryCache, HttpContextAccessor, ResponseCompression, Core Services
builder.Services.AddMemoryCache();
builder.Services.AddHttpContextAccessor();
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});
builder.Services.Configure<BrotliCompressionProviderOptions>(options =>
{
    options.Level = CompressionLevel.Fastest;
});
builder.Services.Configure<GzipCompressionProviderOptions>(options =>
{
    options.Level = CompressionLevel.Fastest;
});

builder.Services.AddScoped<ErrorCodeService>();
builder.Services.AddScoped<IAccessControlService, AccessControlService>();
builder.Services.AddScoped<AuthCheckFilter>();
builder.Services.AddTransient<InternalApiRelayHandler>();

// 4. HttpClient for AuthCore (P 서버) 및 하위 내부 API 재호출용 Relay Client
builder.Services.AddHttpClient("AuthCore", (sp, client) =>
{
    var authOpts = sp.GetRequiredService<IOptions<AuthOptions>>().Value;
    var baseUrl = !string.IsNullOrWhiteSpace(authOpts.AuthCoreBaseUrl)
        ? authOpts.AuthCoreBaseUrl
        : (builder.Environment.IsProduction() ? "https://s.hrc.kr/APIs/p/" : "https://stest.hrc.kr/APIs/p/");
    client.BaseAddress = new Uri(baseUrl);
    client.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddHttpClient("InternalApi", client =>
{
    client.Timeout = TimeSpan.FromSeconds(30);
}).AddHttpMessageHandler<InternalApiRelayHandler>();

// 5. Controllers & Global AuthCheckFilter
builder.Services.AddControllers(options =>
{
    options.Filters.Add<AuthCheckFilter>();
}).AddJsonOptions(options =>
{
    options.JsonSerializerOptions.NumberHandling =
        System.Text.Json.Serialization.JsonNumberHandling.AllowNamedFloatingPointLiterals;
});

// 6. CORS Policy (운영 환경 기본 도메인 화이트리스트 강제 + 비상 전환 스위치 지원)
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        if (builder.Environment.IsDevelopment())
        {
            policy.SetIsOriginAllowed(_ => true)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
            return;
        }

        var allowed = builder.Configuration
            .GetSection("Cors:AllowedOrigins")
            .Get<string[]>()?
            .Where(o => !string.IsNullOrWhiteSpace(o))
            .ToArray() ?? Array.Empty<string>();

        var allowAnyFallback = builder.Configuration.GetValue<bool>("Cors:AllowAnyOriginFallback");

        if (allowed.Length == 0)
        {
            if (allowAnyFallback)
            {
                policy.SetIsOriginAllowed(_ => true)
                      .AllowAnyHeader()
                      .AllowAnyMethod()
                      .AllowCredentials();
                return;
            }

            // 운영 Fail-Safe 기본 허용 도메인
            allowed = new[] { "https://s.hrc.kr", "https://stest.hrc.kr" };
        }

        policy.WithOrigins(allowed)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

// 7. Swagger / OpenAPI (개발 환경에서만 노출)
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "설문온 Survey Management (Woo) Core API",
        Version = "v1",
        Description = "설문온 표준 인증(X-Auth-Token), 외부망 IP 핸들링, 마스터 권한, 에러코드 자동관리 API"
    });

    c.AddSecurityDefinition("X-Auth-Token", new OpenApiSecurityScheme
    {
        Description = "HRC 표준 인증 토큰 헤더 (X-Auth-Token)",
        Name = "X-Auth-Token",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "X-Auth-Token" }
            },
            Array.Empty<string>()
        }
    });

    c.AddSecurityDefinition("Authorization", new OpenApiSecurityScheme
    {
        Description = "Authorization 헤더 (예: Bearer {token})",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Authorization" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// 8. HTTP Pipeline (Swagger는 오직 IsDevelopment 내부에서만 활성화)
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "Core API v1"));
}
else
{
    app.UseExceptionHandler("/error");
    app.UseHttpsRedirection();
}

// 공통 보안 응답 헤더 주입
app.Use(async (ctx, next) =>
{
    ctx.Response.Headers.TryAdd("X-Content-Type-Options", "nosniff");
    ctx.Response.Headers.TryAdd("X-Frame-Options", "SAMEORIGIN");
    ctx.Response.Headers.TryAdd("Referrer-Policy", "strict-origin-when-cross-origin");
    ctx.Response.Headers.Remove("X-Powered-By");
    await next();
});

app.UseCors("AllowFrontend");
app.UseResponseCompression();
app.UseMiddleware<GlobalExceptionMiddleware>();
app.UseAuthorization();

// 운영 환경 표준 익명 예외 창구 (스택트레이스 노출 및 401 오인 방지)
app.Map("/error", [AllowAnonymous] (HttpContext httpContext) =>
    Results.Json(
        ApiResponse.Error(ErrorCodes.InternalServerError, "서버 내부 오류가 발생하였습니다.", httpContext.TraceIdentifier),
        statusCode: StatusCodes.Status500InternalServerError));

app.MapControllers();

app.Run();
