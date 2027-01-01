using System.ComponentModel.DataAnnotations.Schema;

namespace MapApp.API.Models
{
    /// <summary>
    /// Kullanıcı ile Rol arasındaki Çoka-Çok ara tablo entity'si.
    /// Bir kullanıcının birden fazla rolü olabilir; bir rol birden fazla kullanıcıya atanabilir.
    /// Bu tablo BaseEntity'den türemez; birleşik anahtar (UserId + RoleId) kullanır.
    /// </summary>
    [Table("user_roles")]
    public class UserRole
    {
        /// <summary>İlişkilendirilen kullanıcının kimliği.</summary>
        public int UserId { get; set; }

        /// <summary>Atanan rolün kimliği.</summary>
        public int RoleId { get; set; }

        /// <summary>Kullanıcı navigasyon özelliği.</summary>
        public User User { get; set; } = default!;

        /// <summary>Rol navigasyon özelliği.</summary>
        public Role Role { get; set; } = default!;
    }
}
