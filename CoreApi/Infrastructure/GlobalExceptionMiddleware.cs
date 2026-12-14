using System.Text.Json;
using CoreApi.Common;
using CoreApi.Services;

namespace CoreApi.Infrastructure;

/// <summary>
/// 전역 예외 처리 미들웨어 (HSRTapi ApiExceptionMiddleware 기준 정렬)
/// - 클라이언트 연결 취소(OperationCanceledException) → 499 정상 취소 처리
/// - Response.HasStarted 방어
/// - pro_error_code 기반 에러 메시지 조회 + request_id(TraceIdentifier) 포함 반환
/// </summary>
public class GlobalExceptionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionMiddleware> _logger;
    private readonly JsonSerializerOptions _jsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = null
    };

    public GlobalExceptionMiddleware(RequestDelegate next, ILogger<GlobalExceptionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context, ErrorCodeService errService)
    {
        try
        {
            await _next(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            // 브라우저 페이지 이동, 새로고침, AbortController 취소 등 정상 취소
            _logger.LogDebug("Request canceled by client (RequestAborted). Path={Path} TraceIdentifier={TraceIdentifier}",
                context.Request.Path, context.TraceIdentifier);
            if (!context.Response.HasStarted)
            {
                context.Response.StatusCode = 499; // Client Closed Request
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception caught by middleware on Path={Path} TraceIdentifier={TraceIdentifier}",
                context.Request.Path, context.TraceIdentifier);

            if (context.Response.HasStarted)
            {
                throw;
            }

            context.Response.Clear();
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            context.Response.ContentType = "application/json; charset=utf-8";

            var errText = await errService.GetErrorTextAsync(
                ErrorCodes.InternalServerError,
                "서버 내부 오류가 발생하였습니다.",
                "500",
                CancellationToken.None);

            var response = ApiResponse.Error(ErrorCodes.InternalServerError, errText, context.TraceIdentifier);
            var json = JsonSerializer.Serialize(response, _jsonOptions);
            await context.Response.WriteAsync(json);
        }
    }
}
