using System.ComponentModel.DataAnnotations.Schema;

namespace MapApp.API.Models
{
    /// <summary>
    /// Kullanıcıya rolünden bağımsız doğrudan atanan özel yetkiler için ara tablo entity'si.
    /// Rol tabanlı yetkilendirmeyi tamamlamak veya geçici istisnalar tanımlamak için kullanılır.
    /// </summary>
    [Table("user_permissions")]
    public class UserPermission
    {
        /// <summary>Özel yetki atanan kullanıcının kimliği.</summary>
        public int UserId { get; set; }

        /// <summary>Doğrudan atanan yetkinin kimliği.</summary>
        public int PermissionId { get; set; }

        /// <summary>Kullanıcı navigasyon özelliği.</summary>
        public User User { get; set; } = default!;

        /// <summary>Yetki navigasyon özelliği.</summary>
        public Permission Permission { get; set; } = default!;
    }
}
