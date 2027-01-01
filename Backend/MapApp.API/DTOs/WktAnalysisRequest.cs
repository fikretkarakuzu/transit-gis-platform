using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// Veritabanında kaydı olmayan geçici analiz poligonu için WKT tabanlı sorgu isteği.
    /// Frontend'den EPSG:4326 WKT metni gönderilir.
    /// </summary>
    public class WktAnalysisRequest
    {
        public string WktString { get; set; } = string.Empty;
        /// <summary>JWT'den atanır; istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }

        /// <summary>
        /// Dolu ise get-*-by-wkt sonucundaki envanter kayıtları aktif oturuma bağlanır (F5 sonrası kalır).
        /// </summary>
        public string? SessionId { get; set; }
    }
}
