using System.ComponentModel.DataAnnotations.Schema;
using MapApp.API.Models.Common;
using NetTopologySuite.Geometries;

namespace MapApp.API.Models
{
    /// <summary>
    /// Haritada çizilen nokta (Point) geometrilerini temsil eden veritabanı entity'si.
    /// Tablo adı kurumsal küçük harf/snake_case standardına uygun olarak point_datas şeklindedir.
    /// BaseEntity.CreatedAt sütunu veritabanında created_date olarak eşlenir (geriye dönük uyumluluk).
    /// </summary>
    [Table("point_datas")]
    public class PointData : BaseEntity
    {
        /// <summary>Çizimin kullanıcı tarafından verilen adı (popup / öznitelik tablosu).</summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>Çizimin haritadaki rengi (hex format: örn. #FF5733).</summary>
        public string Color { get; set; } = "#3388ff";

        /// <summary>Coğrafi nokta verisi — PostGIS geometry sütunu (WGS84 / EPSG:4326).</summary>
        public Geometry Geom { get; set; } = default!;

        /// <summary>Çizimi oluşturan kullanıcının kimliği.</summary>
        public int UserId { get; set; }

        /// <summary>Çizimi oluşturan kullanıcı navigasyon özelliği.</summary>
        public User User { get; set; } = default!;

        /// <summary>Aktif ekran oturumunu ayırt etmek için kullanılır (F5 sonrası aynı sekmede korunur).</summary>
        public string SessionId { get; set; } = string.Empty;

        /// <summary>Son güncelleme veya soft-delete işleminin UTC zaman damgası.</summary>
        public DateTime? ModifiedDate { get; set; }

        /// <summary>Son güncellemeyi veya konum değişikliğini yapan aktif kullanıcının Id'si.</summary>
        public int? ModifiedUserId { get; set; }
    }
}
