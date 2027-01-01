namespace MapApp.API.Services
{
    /// <summary>
    /// GeoServer WFS isteği başarısız olduğunda, sunucu yanıt gövdesiyle birlikte fırlatılır.
    /// </summary>
    public class GeoServerWfsException : Exception
    {
        public string? GeoServerResponse { get; }

        public GeoServerWfsException(string message, string? geoServerResponse, Exception? innerException = null)
            : base(message, innerException)
        {
            GeoServerResponse = geoServerResponse;
        }
    }
}
