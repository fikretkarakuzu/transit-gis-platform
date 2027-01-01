using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// Frontend'den gelen yeni çizim kayıt isteğini temsil eder.
    /// Controller bu DTO'yu doğrudan Service katmanına iletir.
    /// </summary>
    public class GeometrySaveRequest
    {
        public string Wkt { get; set; } = string.Empty;
        public string Type { get; set; } = string.Empty;
        /// <summary>JWT'den atanır; istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }
        public string SessionId { get; set; } = string.Empty;

        // Popup'tan gelen çizim adı (boş bırakılırsa varsayılan "-" kullanılır)
        public string Name { get; set; } = string.Empty;

        // Popup'tan gelen hex renk kodu (örn. #3388ff)
        public string Color { get; set; } = string.Empty;
    }
}
