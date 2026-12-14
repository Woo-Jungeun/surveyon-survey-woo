namespace CoreApi.Common;

/// <summary>
/// 설문온 표준 에러/성공 코드 상수 (HOpen.public.pro_error_code 매핑 기준)
/// </summary>
public static class ErrorCodes
{
    public const string Success = "777";
    public const string BadRequest = "400";
    public const string Unauthorized = "401";
    public const string ExternalAccessRestricted = "402";
    public const string Forbidden = "403";
    public const string NotFound = "404";
    public const string Conflict = "409";
    public const string RateLimited = "429";
    public const string InternalServerError = "500";

    public static string FromStatusCode(int statusCode) => statusCode switch
    {
        200 => Success,
        400 => BadRequest,
        401 => Unauthorized,
        403 => Forbidden,
        404 => NotFound,
        409 => Conflict,
        429 => RateLimited,
        _ => InternalServerError
    };
}
