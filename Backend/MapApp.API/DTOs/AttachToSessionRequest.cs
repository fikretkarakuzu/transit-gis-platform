using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// Arşivden haritaya geri çağrılan bir çizimi aktif oturuma bağlamak için gönderilen istek.
    /// geometryType: Point | LineString | Polygon — hangi tabloda aranacağını belirler.
    /// </summary>
    public class AttachToSessionRequest
    {
        /// <summary>JWT'den atanır; istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }
        public int DrawingId { get; set; }
        public string SessionId { get; set; } = string.Empty;
        public string GeometryType { get; set; } = string.Empty;
    }
}
