using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// Tek bir çizim kaydını soft-delete etmek için gönderilen istek.
    /// geometryType: Point | LineString | Polygon
    /// </summary>
    public class DeleteDrawingRequest
    {
        /// <summary>JWT'den atanır; istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }
        public string GeometryType { get; set; } = string.Empty;
        public int Id { get; set; }
    }
}
