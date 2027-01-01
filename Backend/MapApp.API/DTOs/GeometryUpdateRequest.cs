using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// Mevcut bir çizimin özniteliklerini ve isteğe bağlı olarak geometrisini güncellemek için kullanılan istek DTO'su.
    /// Çizim Id'si route parametresinden gelir.
    /// WktString dolu ise Geom alanı da güncellenir; boşsa yalnızca Name/Color değişir.
    /// </summary>
    public class GeometryUpdateRequest
    {
        /// <summary>Point | LineString | Polygon — hangi tabloda aranacağını belirler.</summary>
        public string GeometryType { get; set; } = string.Empty;

        /// <summary>Kaydın sahibi kullanıcı Id'si; JWT'den atanır, istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }

        /// <summary>
        /// Güncellemeyi yapan aktif kullanıcı Id'si.
        /// JWT'den atanır, istemciden okunmaz.
        /// </summary>
        [JsonIgnore]
        public int ModifiedUserId { get; set; }

        public string Name { get; set; } = string.Empty;
        public string Color { get; set; } = string.Empty;

        /// <summary>
        /// Opsiyonel WKT geometri metni. Dolu gelirse NetTopologySuite ile parse edilip Geom sütununa yazılır
        /// (sürükle-bırak konum güncellemesi gibi senaryolar için).
        /// </summary>
        public string WktString { get; set; } = string.Empty;
    }
}
