using System.IO.Compression;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.OpenApi.Models;
using CoreApi.Data;
using CoreApi.Infrastructure;
using CoreApi.Services;

var builder = WebApplication.CreateBuilder(args);

// 1. AppSettings & Options binding (Auth + InternalAuth 호환)
builder.Services.Configure<AuthOptions>(builder.Configuration.GetSection("Auth"));
builder.Services.Configure<AuthOptions>(builder.Configuration.GetSection("InternalAuth"));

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

// 3. MemoryCache, ResponseCompression, Core Services
builder.Services.AddMemoryCache();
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

// 4. HttpClient for AuthCore (stest.hrc.kr/APIs/p/ for Dev vs s.hrc.kr/APIs/p/ for Prod)
builder.Services.AddHttpClient("AuthCore", (sp, client) =>
{
    var authOpts = sp.GetRequiredService<IOptions<AuthOptions>>().Value;
    var baseUrl = !string.IsNullOrWhiteSpace(authOpts.AuthCoreBaseUrl)
        ? authOpts.AuthCoreBaseUrl
        : (builder.Environment.IsProduction() ? "https://s.hrc.kr/APIs/p/" : "https://stest.hrc.kr/APIs/p/");
    client.BaseAddress = new Uri(baseUrl);
    client.Timeout = TimeSpan.FromSeconds(10);
});

// 5. Controllers & Global AuthCheckFilter
builder.Services.AddControllers(options =>
{
    options.Filters.Add<AuthCheckFilter>();
}).AddJsonOptions(options =>
{
    options.JsonSerializerOptions.NumberHandling =
        System.Text.Json.Serialization.JsonNumberHandling.AllowNamedFloatingPointLiterals;
});

// 6. CORS Policy (HSRTapi 표준: AllowCredentials 지원 + 운영 화이트리스트)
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
            .Get<string[]>() ?? Array.Empty<string>();

        if (allowed.Length == 0)
        {
            policy.SetIsOriginAllowed(_ => true)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
            return;
        }

        policy.WithOrigins(allowed)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

// 7. Swagger / OpenAPI (X-Auth-Token + Authorization Bearer 동시 지원)
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "설문온 NewProject Core API",
        Version = "v1",
        Description = "설문온 표준 인증(X-Auth-Token), 외부망 IP 핸들링, 마스터 권한, 에러코드 자동관리 스타터 API"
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

// 8. HTTP Pipeline
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "Core API v1"));
}

app.UseCors("AllowFrontend");
app.UseResponseCompression();
if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}
app.UseMiddleware<GlobalExceptionMiddleware>();
app.UseAuthorization();
app.MapControllers();

app.Run();
