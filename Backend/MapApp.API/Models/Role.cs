using System.ComponentModel.DataAnnotations.Schema;
using MapApp.API.Models.Common;

namespace MapApp.API.Models
{
    /// <summary>
    /// RBAC mimarisinde kullanıcı gruplarını temsil eden rol entity'si.
    /// BaseEntity üzerinden ortak kimlik, zaman damgası ve soft delete alanlarını devralır.
    /// </summary>
    [Table("roles")]
    public class Role : BaseEntity
    {
        /// <summary>Rolün görünen adı (ör. Sistem Yöneticisi, Standart Kullanıcı).</summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>Rolün işlevini açıklayan isteğe bağlı metin.</summary>
        public string? Description { get; set; }

        /// <summary>Bu role atanmış kullanıcı ilişkileri.</summary>
        public ICollection<UserRole> UserRoles { get; set; } = new List<UserRole>();

        /// <summary>Bu role bağlı yetki ilişkileri.</summary>
        public ICollection<RolePermission> RolePermissions { get; set; } = new List<RolePermission>();
    }
}
