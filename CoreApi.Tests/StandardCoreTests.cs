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
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Xunit;

namespace CoreApi.Tests;

public class StandardCoreTests
{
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
    public async Task AuthCheckFilter_DisableAuth_SupportsDevPersonaHeader()
    {
        var cache = new MemoryCache(new MemoryCacheOptions());
        var errService = ErrorCodeService.CreateWithResolver(
            cache,
            NullLogger<ErrorCodeService>.Instance,
            (_, fallback, _, _) => Task.FromResult(fallback));

        var handler = new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.OK));
        var filter = new AuthCheckFilter(
            new StubHttpClientFactory(handler),
            cache,
            Options.Create(new AuthOptions { DisableAuth = true, DefaultDevUserId = "syhong" }),
            errService,
            NullLogger<AuthCheckFilter>.Instance);

        var http = new DefaultHttpContext();
        http.Request.Path = "/api/new/me";
        http.Request.Headers["X-Dev-User"] = "onmaster";
        var ctx = CreateFilterContext(http);

        await filter.OnAuthorizationAsync(ctx);

        Assert.Null(ctx.Result);
        Assert.Equal("onmaster", http.Items[HttpContextKeys.UserId]);
        Assert.Equal(AccessControlService.MasterGroupCode, http.Items[HttpContextKeys.GroupCode]);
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
