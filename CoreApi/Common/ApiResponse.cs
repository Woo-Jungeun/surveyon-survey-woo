using System.Text.Json.Serialization;

namespace CoreApi.Common;

/// <summary>
/// 설문온 공통 표준 API 응답 봉투 (HSRTapi / P / O / S 통일 규격)
/// 형식: { "success": "777", "message": "...", "resultjson": ..., "request_id": "..." }
/// </summary>
public record ApiResponse<T>
{
    [JsonPropertyName("success")]
    public string Success { get; init; } = ErrorCodes.Success;

    [JsonPropertyName("message")]
    public string Message { get; init; } = "성공적으로 처리되었습니다.";

    [JsonPropertyName("resultjson")]
    public T? ResultJson { get; init; }

    [JsonPropertyName("request_id")]
    public string? RequestId { get; init; }

    public static ApiResponse<T> Ok(T? data, string message = "성공적으로 처리되었습니다.", string? requestId = null)
        => new()
        {
            Success = ErrorCodes.Success,
            Message = message,
            ResultJson = data,
            RequestId = requestId
        };

    public static ApiResponse<T> Error(string errorCode, string message, string? requestId = null, T? data = default)
        => new()
        {
            Success = errorCode,
            Message = message,
            ResultJson = data,
            RequestId = requestId
        };
}

public record ApiResponse : ApiResponse<object>
{
    public static new ApiResponse Ok(object? data = null, string message = "성공적으로 처리되었습니다.", string? requestId = null)
        => new()
        {
            Success = ErrorCodes.Success,
            Message = message,
            ResultJson = data,
            RequestId = requestId
        };

    public static ApiResponse Error(string errorCode, string message, string? requestId = null)
        => new()
        {
            Success = errorCode,
            Message = message,
            ResultJson = null,
            RequestId = requestId
        };
}
