using System.ComponentModel.DataAnnotations.Schema;
using MapApp.API.Models.Common;

namespace MapApp.API.Models
{
    /// <summary>
    /// POI kategori ağacı — kendi kendine referans (ParentId) ile ana/alt kategori hiyerarşisi kurar.
    /// </summary>
    [Table("poi_categories")]
    public class PoiCategory : BaseEntity
    {
        /// <summary>Kategori görünen adı (ör. Yeme İçme, Restoran).</summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>Üst kategori kimliği; kök kategorilerde null.</summary>
        public int? ParentId { get; set; }

        /// <summary>Üst kategori navigasyonu.</summary>
        public PoiCategory? Parent { get; set; }

        /// <summary>Alt kategoriler.</summary>
        public ICollection<PoiCategory> Children { get; set; } = new List<PoiCategory>();

        /// <summary>Bu kategoriye bağlı POI kayıtları.</summary>
        public ICollection<Poi> Pois { get; set; } = new List<Poi>();
    }
}
