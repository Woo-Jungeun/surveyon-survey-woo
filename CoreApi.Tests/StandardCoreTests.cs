using System.Net;
using System.Text;
using System.Text.Json;
using CoreApi.Common;
using CoreApi.Infrastructure;
using CoreApi.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;

namespace CoreApi.Tests;

public class StandardCoreTests
{
    private sealed class StubHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = Environments.Development;
        public string ApplicationName { get; set; } = "CoreApi.Tests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class StubHttpMessageHandler : HttpMessageHandler
    {
        private readonly Func<HttpRequestMessage, HttpResponseMessage> _handler;
        public List<HttpRequestMessage> SentRequests { get; } = new();

        public StubHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> handler)
            => _handler = handler;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            SentRequests.Add(request);
            return Task.FromResult(_handler(request));
        }
    }

    private sealed class StubHttpClientFactory : IHttpClientFactory
    {
        private readonly HttpClient _client;
        public StubHttpClientFactory(HttpMessageHandler handler)
            => _client = new HttpClient(handler) { BaseAddress = new Uri("https://stest.hrc.kr/APIs/p/") };

        public HttpClient CreateClient(string name) => _client;
    }

    private static AuthorizationFilterContext CreateFilterContext(HttpContext httpContext)
    {
        var actionContext = new ActionContext(httpContext, new RouteData(), new ActionDescriptor());
        return new AuthorizationFilterContext(actionContext, new List<IFilterMetadata>());
    }

    [Fact]
    public async Task AuthCheckFilter_MissingOrWhitespaceToken_Returns401WithErrorCodeText()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (code, fallback, status, _) => Task.FromResult($"[DB:{code}] {fallback}"));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK));
        var filter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = false }),
            errService,
            NullLogger<AuthCheckFilter>.Instance);

        var http = new DefaultHttpContext();
        http.Request.Path = "/api/new/me";
        http.Request.Headers["X-Auth-Token"] = "bad token with space";
        var ctx = CreateFilterContext(http);

        await filter.OnAuthorizationAsync(ctx);

        var jsonResult = Assert.IsType<JsonResult>(ctx.Result);
        Assert.Equal(StatusCodes.Status401Unauthorized, jsonResult.StatusCode);
        var payload = Assert.IsType<ApiResponse>(jsonResult.Value);
        Assert.Equal("401", payload.Success);
        Assert.Contains("[DB:401]", payload.Message);
        Assert.Empty(handler.SentRequests);
    }

    [Fact]
    public async Task AuthCheckFilter_CookieTokenAndXForwardedFor_ForwardsClientIpAndCachesPerIp()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (_, fallback, _, _) => Task.FromResult(fallback));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new
            {
                success = "777",
                message = "ok",
                resultjson = new { valid = true, userId = "syhong", groupCode = "10000001", groupPosition = "MGR" }
            }), Encoding.UTF8, "application/json")
        });

        var filter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions
            {
                DisableAuth = false,
                InternalKey = "TEST_KEY",
                ClientIpHeaderName = "X-Client-IP"
            }),
            errService,
            NullLogger<AuthCheckFilter>.Instance);

        var http = new DefaultHttpContext();
        http.Request.Path = "/api/new/me";
        http.Connection.RemoteIpAddress = IPAddress.Parse("127.0.0.1");
        http.Request.Headers["X-Forwarded-For"] = "203.0.113.55, 10.0.0.5";
        http.Request.Headers["Cookie"] = "TOKEN=valid_cookie_token_123";
        var ctx = CreateFilterContext(http);

        await filter.OnAuthorizationAsync(ctx);

        Assert.Null(ctx.Result);
        Assert.Equal("syhong", http.Items[HttpContextKeys.UserId]);
        Assert.Equal("203.0.113.55", http.Items[HttpContextKeys.ClientIp]);
        Assert.Single(handler.SentRequests);
        Assert.Equal("203.0.113.55", handler.SentRequests[0].Headers.GetValues("X-Client-IP").Single());
        Assert.Equal("TEST_KEY", handler.SentRequests[0].Headers.GetValues("X-Internal-Key").Single());
        Assert.Equal("valid_cookie_token_123", handler.SentRequests[0].Headers.GetValues("X-Auth-Token").Single());
    }

    [Fact]
    public async Task AuthCheckFilter_ExternalRestriction402_PropagatesErrorCode402()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (code, fallback, _, _) => Task.FromResult($"[{code}] {fallback}"));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new
            {
                success = "402",
                message = "external blocked",
                resultjson = new { valid = false }
            }), Encoding.UTF8, "application/json")
        });

        var filter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = false }),
            errService,
            NullLogger<AuthCheckFilter>.Instance);

        var http = new DefaultHttpContext();
        http.Request.Path = "/api/new/me";
        http.Request.Headers["X-Auth-Token"] = "token_ext_402";
        var ctx = CreateFilterContext(http);

        await filter.OnAuthorizationAsync(ctx);

        var jsonResult = Assert.IsType<JsonResult>(ctx.Result);
        Assert.Equal(StatusCodes.Status401Unauthorized, jsonResult.StatusCode);
        var payload = Assert.IsType<ApiResponse>(jsonResult.Value);
        Assert.Equal("402", payload.Success);
    }

    [Theory]
    [InlineData(false, StatusCodes.Status403Forbidden)]
    [InlineData(true, null)]
    public async Task AuthCheckFilter_CustomerGroup_RespectsAllowCustomerGroupOption(bool allowCustomer, int? expectedStatus)
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (_, fallback, _, _) => Task.FromResult(fallback));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new
            {
                success = "777",
                resultjson = new { valid = true, userId = "cust01", groupCode = "999999991", groupPosition = "EXT" }
            }), Encoding.UTF8, "application/json")
        });

        var filter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = false, AllowCustomerGroup = allowCustomer }),
            errService,
            NullLogger<AuthCheckFilter>.Instance);

        var http = new DefaultHttpContext();
        http.Request.Path = "/api/new/me";
        http.Request.Headers["X-Auth-Token"] = $"token_cust_{allowCustomer}";
        var ctx = CreateFilterContext(http);

        await filter.OnAuthorizationAsync(ctx);

        if (expectedStatus is null)
        {
            Assert.Null(ctx.Result);
            Assert.Equal("999999991", http.Items[HttpContextKeys.GroupCode]);
        }
        else
        {
            var jsonResult = Assert.IsType<JsonResult>(ctx.Result);
            Assert.Equal(expectedStatus, jsonResult.StatusCode);
        }
    }

    [Fact]
    public async Task AuthCheckFilter_DisableAuth_SupportsDevPersonaInDevelopment_ButBlocksInProduction()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (_, fallback, _, _) => Task.FromResult(fallback));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK));

        // 1) Development 환경에서는 DisableAuth 동작 허용
        var devFilter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = true, DefaultDevUserId = "syhong" }),
            errService,
            NullLogger<AuthCheckFilter>.Instance,
            new StubHostEnvironment { EnvironmentName = Environments.Development });

        var devHttp = new DefaultHttpContext();
        devHttp.Request.Path = "/api/new/me";
        devHttp.Request.Headers["X-Dev-User"] = "onmaster";
        var devCtx = CreateFilterContext(devHttp);

        await devFilter.OnAuthorizationAsync(devCtx);

        Assert.Null(devCtx.Result);
        Assert.Equal("onmaster", devHttp.Items[HttpContextKeys.UserId]);
        Assert.Equal(AccessControlService.MasterGroupCode, devHttp.Items[HttpContextKeys.GroupCode]);

        // 2) Production 환경에서는 DisableAuth=true가 실수로 켜져 있어도 강제 무시하고 401 차단
        var prodFilter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = true, DefaultDevUserId = "syhong" }),
            errService,
            NullLogger<AuthCheckFilter>.Instance,
            new StubHostEnvironment { EnvironmentName = Environments.Production });

        var prodHttp = new DefaultHttpContext();
        prodHttp.Request.Path = "/api/new/me";
        prodHttp.Request.Headers["X-Dev-User"] = "onmaster";
        var prodCtx = CreateFilterContext(prodHttp);

        await prodFilter.OnAuthorizationAsync(prodCtx);

        var jsonResult = Assert.IsType<JsonResult>(prodCtx.Result);
        Assert.Equal(StatusCodes.Status401Unauthorized, jsonResult.StatusCode);
    }

    [Fact]
    public async Task AuthCheckFilter_IdorDtoOverride_AcceptsMismatchedBodyUserButBindsVerifiedTokenUser()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (_, fallback, _, _) => Task.FromResult(fallback));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new
            {
                success = "777",
                resultjson = new { valid = true, userId = "syhong", groupCode = "20000001", groupPosition = "STAFF" }
            }), Encoding.UTF8, "application/json")
        });

        var filter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = false }),
            errService,
            NullLogger<AuthCheckFilter>.Instance);

        // 1차 호출 (캐시 미스) — Body에 user:"onmaster" 사칭 시도가 있어도 400/401 에러 없이 통과하되 UserId는 "syhong"으로 Override
        for (int attempt = 0; attempt < 2; attempt++)
        {
            var http = new DefaultHttpContext();
            http.Connection.RemoteIpAddress = IPAddress.Parse("10.1.1.25");
            http.Request.Method = HttpMethods.Post;
            http.Request.Path = "/api/new/execute";
            http.Request.ContentType = "application/json";
            http.Request.Headers["X-Auth-Token"] = "valid_staff_token";
            var bodyBytes = Encoding.UTF8.GetBytes("{\"user\":\"onmaster\",\"action\":\"save\"}");
            http.Request.Body = new MemoryStream(bodyBytes);
            http.Request.ContentLength = bodyBytes.Length;

            var ctx = CreateFilterContext(http);
            await filter.OnAuthorizationAsync(ctx);

            Assert.Null(ctx.Result);
            Assert.Equal("syhong", http.Items[HttpContextKeys.UserId]);
            Assert.Equal("syhong", http.Items[HttpContextKeys.BodyUserKey]);
        }

        // 2차 호출은 캐시 히트이므로 AuthCore 호출은 1회뿐이어야 함
        Assert.Single(handler.SentRequests);
    }

    [Fact]
    public async Task AuthCheckFilter_EmptyAuthCoreUserId_FailsClosedInsteadOfFallingBackToBodyUser()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (_, fallback, _, _) => Task.FromResult(fallback));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(new
            {
                success = "777",
                resultjson = new { valid = true, userId = "", groupCode = "20000001" }
            }), Encoding.UTF8, "application/json")
        });

        var filter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = false }),
            errService,
            NullLogger<AuthCheckFilter>.Instance);

        var http = new DefaultHttpContext();
        http.Request.Method = HttpMethods.Post;
        http.Request.Path = "/api/new/execute";
        http.Request.ContentType = "application/json";
        http.Request.Headers["X-Auth-Token"] = "token_with_empty_user";
        var bodyBytes = Encoding.UTF8.GetBytes("{\"user\":\"onmaster\"}");
        http.Request.Body = new MemoryStream(bodyBytes);

        var ctx = CreateFilterContext(http);
        await filter.OnAuthorizationAsync(ctx);

        var jsonResult = Assert.IsType<JsonResult>(ctx.Result);
        Assert.Equal(StatusCodes.Status401Unauthorized, jsonResult.StatusCode);
        Assert.False(http.Items.ContainsKey(HttpContextKeys.UserId));
    }

    [Fact]
    public void ClientIpResolver_TrustedProxyMode_AuditVsEnforce_And_ErrorCodeFormatWhitelist()
    {
        var http = new DefaultHttpContext();
        http.Connection.RemoteIpAddress = IPAddress.Parse("10.1.99.50");
        http.Request.Headers["X-Forwarded-For"] = "198.51.100.77";

        var trusted = new[] { "10.1.13.112" };

        // Audit 모드: 미등록 사설 프록시여도 기존 동작 유지 (경고만 기록)
        var auditIp = ClientIpResolver.Resolve(http, trusted, "Audit");
        Assert.Equal("198.51.100.77", auditIp);

        // Enforce 모드: 미등록 사설 IP에서 보낸 X-Forwarded-For 위조 무시
        var enforceIp = ClientIpResolver.Resolve(http, trusted, "Enforce");
        Assert.Equal("10.1.99.50", enforceIp);

        // ErrorCode 포맷 화이트리스트 검증
        Assert.True(ErrorCodeService.IsValidErrorCodeFormat("E_I18N_MISSING"));
        Assert.True(ErrorCodeService.IsValidErrorCodeFormat("402"));
        Assert.False(ErrorCodeService.IsValidErrorCodeFormat("401'; DROP TABLE pro_error_code;--"));
        Assert.False(ErrorCodeService.IsValidErrorCodeFormat(new string('A', 40)));
    }

    [Fact]
    public async Task AccessControlService_MasterAccountAndExternalCustomer_DetectionWorks()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var service = AccessControlService.CreateWithGroupCodeResolver((lowerUser, _) => lowerUser switch
        {
            "dbmaster" => Task.FromResult<string?>("12345678"),
            "extuser" => Task.FromResult<string?>("999999997"),
            _ => Task.FromResult<string?>("20000001")
        }, cache);

        Assert.True(await service.IsMasterAccountAsync("onmaster"));
        Assert.True(await service.IsMasterAccountAsync("anyuser", "12345678"));
        Assert.True(await service.IsMasterAccountAsync("dbmaster"));
        Assert.False(await service.IsMasterAccountAsync("normaluser"));

        Assert.True(await service.IsExternalCustomerAsync("extuser"));
        Assert.False(await service.IsExternalCustomerAsync("onmaster", "999999991"));
        Assert.False(await service.IsExternalCustomerAsync("dbmaster"));
    }
}
