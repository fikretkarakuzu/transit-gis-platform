namespace MapApp.API.Services
{
    /// <summary>
    /// Service katmanından Controller'a dönen standart sonuç sarmalayıcısı.
    /// Controller HTTP durum kodunu buradan okuyarak yanıt üretir; iş mantığı Controller'da kalmaz.
    /// </summary>
    public class MapServiceResult<T>
    {
        public bool IsSuccess { get; private init; }
        public T? Data { get; private init; }
        public string? ErrorMessage { get; private init; }
        public int StatusCode { get; private init; }

        public static MapServiceResult<T> Success(T data, int statusCode = 200) =>
            new() { IsSuccess = true, Data = data, StatusCode = statusCode };

        public static MapServiceResult<T> Failure(string errorMessage, int statusCode) =>
            new() { IsSuccess = false, ErrorMessage = errorMessage, StatusCode = statusCode };
    }
}
