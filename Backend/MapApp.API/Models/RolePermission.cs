using System.ComponentModel.DataAnnotations.Schema;

namespace MapApp.API.Models
{
    /// <summary>
    /// Rol ile Yetki arasındaki Çoka-Çok ara tablo entity'si.
    /// Bir role birden fazla yetki atanabilir; bir yetki birden fazla role bağlanabilir.
    /// </summary>
    [Table("role_permissions")]
    public class RolePermission
    {
        /// <summary>Yetkinin atandığı rolün kimliği.</summary>
        public int RoleId { get; set; }

        /// <summary>Role atanan yetkinin kimliği.</summary>
        public int PermissionId { get; set; }

        /// <summary>Rol navigasyon özelliği.</summary>
        public Role Role { get; set; } = default!;

        /// <summary>Yetki navigasyon özelliği.</summary>
        public Permission Permission { get; set; } = default!;
    }
}
