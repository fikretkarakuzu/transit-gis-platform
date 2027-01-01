using System.ComponentModel.DataAnnotations.Schema;
using MapApp.API.Models.Common;
using NetTopologySuite.Geometries;

namespace MapApp.API.Models
{
    /// <summary>
    /// CBS Point of Interest kaydı — PostGIS Point geometrisi (EPSG:4326) ile saklanır.
    /// </summary>
    [Table("pois")]
    public class Poi : BaseEntity
    {
        /// <summary>POI görünen adı.</summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>Bağlı kategori kimliği.</summary>
        public int CategoryId { get; set; }

        /// <summary>Kategori navigasyonu.</summary>
        public PoiCategory Category { get; set; } = default!;

        /// <summary>
        /// 7 günlük mesai JSON'u.
        /// Örn: {"Pazartesi":{"isClosed":false,"open":"08:00","close":"17:00"},"Pazar":{"isClosed":true,"open":"","close":""},...}
        /// </summary>
        public string WorkingHours { get; set; } = string.Empty;

        /// <summary>Konum — PostGIS Point, SRID 4326.</summary>
        public Geometry Geom { get; set; } = default!;

        /// <summary>Kaydi oluşturan kullanıcı kimliği.</summary>
        public int UserId { get; set; }

        /// <summary>Oluşturan kullanıcı navigasyonu.</summary>
        public User User { get; set; } = default!;

        /// <summary>Son güncelleme UTC zaman damgası.</summary>
        public DateTime? ModifiedDate { get; set; }
    }
}
