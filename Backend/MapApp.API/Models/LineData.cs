using System.ComponentModel.DataAnnotations.Schema;
using MapApp.API.Models.Common;
using NetTopologySuite.Geometries;

namespace MapApp.API.Models
{
    /// <summary>
    /// Haritada çizilen çizgi (LineString) geometrilerini temsil eden veritabanı entity'si.
    /// Tablo adı kurumsal küçük harf/snake_case standardına uygun olarak line_datas şeklindedir.
    /// </summary>
    [Table("line_datas")]
    public class LineData : BaseEntity
    {
        /// <summary>Çizimin kullanıcı tarafından verilen adı.</summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>Çizimin haritadaki rengi (hex format).</summary>
        public string Color { get; set; } = "#3388ff";

        /// <summary>Coğrafi çizgi verisi (WGS84 / EPSG:4326).</summary>
        public Geometry Geom { get; set; } = default!;

        /// <summary>Çizimi oluşturan kullanıcının kimliği.</summary>
        public int UserId { get; set; }

        /// <summary>Çizimi oluşturan kullanıcı navigasyon özelliği.</summary>
        public User User { get; set; } = default!;

        /// <summary>Aktif ekran oturum kimliği.</summary>
        public string SessionId { get; set; } = string.Empty;

        /// <summary>Son güncelleme veya soft-delete işleminin UTC zaman damgası.</summary>
        public DateTime? ModifiedDate { get; set; }

        /// <summary>Son güncellemeyi yapan kullanıcının kimliği.</summary>
        public int? ModifiedUserId { get; set; }
    }
}
