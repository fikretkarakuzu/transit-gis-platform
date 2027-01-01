using System.ComponentModel.DataAnnotations.Schema;
using MapApp.API.Models.Common;
using NetTopologySuite.Geometries;

namespace MapApp.API.Models
{
    /// <summary>
    /// RBAC mimarisinde atomik yetki tanımlarını temsil eden entity.
    /// SystemName alanı kod tarafında yetki kontrolü için kullanılır (ör. map.draw_point).
    /// Coğrafi alan yetkileri (map.region.*) ayrıca bir sınır poligonu (Boundary) taşır;
    /// böylece "Alan Yetkisi" ana yetki matrisine dinamik olarak dahil olur.
    /// </summary>
    [Table("permissions")]
    public class Permission : BaseEntity
    {
        /// <summary>Yetkinin kullanıcı arayüzünde görünen adı.</summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>Yetkinin kapsamını açıklayan isteğe bağlı metin.</summary>
        public string? Description { get; set; }

        /// <summary>
        /// Kod ve API katmanında kullanılan benzersiz sistem adı.
        /// Nokta notasyonu ile hiyerarşik yapı desteklenir (ör. admin.users.edit).
        /// </summary>
        public string SystemName { get; set; } = string.Empty;

        /// <summary>
        /// Coğrafi alan yetkileri için sınır poligonu (WGS84 / EPSG:4326).
        /// Normal (coğrafi olmayan) yetkilerde null'dır.
        /// </summary>
        public Geometry? Boundary { get; set; }

        /// <summary>Bu yetkiye sahip rol ilişkileri.</summary>
        public ICollection<RolePermission> RolePermissions { get; set; } = new List<RolePermission>();

        /// <summary>Bu yetkinin doğrudan atandığı kullanıcı ilişkileri.</summary>
        public ICollection<UserPermission> UserPermissions { get; set; } = new List<UserPermission>();
    }
}
