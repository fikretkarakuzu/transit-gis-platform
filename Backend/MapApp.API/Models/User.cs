using System.ComponentModel.DataAnnotations.Schema;
using MapApp.API.Models.Common;

namespace MapApp.API.Models
{
    /// <summary>
    /// Uygulama kullanıcılarını temsil eden entity.
    /// BaseEntity'den Id, CreatedAt, IsActive ve IsDeleted alanlarını miras alır.
    /// </summary>
    [Table("users")]
    public class User : BaseEntity
    {
        /// <summary>Kullanıcının benzersiz giriş adı.</summary>
        public string Username { get; set; } = string.Empty;

        /// <summary>Kullanıcının e-posta adresi.</summary>
        public string Email { get; set; } = string.Empty;

        /// <summary>BCrypt ile hash'lenmiş parola değeri; düz metin asla saklanmaz.</summary>
        public string PasswordHash { get; set; } = string.Empty;

        /// <summary>
        /// Kullanıcının klavye kısayol ayarları (JSON).
        /// Örnek: {"drawPoint":"KeyQ","copyFeature":"Ctrl+KeyC"}.
        /// Cloud-synced ayarlar için cihazdan bağımsız merkezi saklama alanıdır.
        /// </summary>
        public string? KeybindSettings { get; set; }

        /// <summary>Haritada yeni çizimler için varsayılan renk (hex).</summary>
        public string DefaultDrawColor { get; set; } = "#3388ff";

        /// <summary>Çizim kaydı sonrası aynı araçla devam etme modu.</summary>
        public bool IsContinuousDrawing { get; set; } = false;

        /// <summary>Çizim sırasında imleci artı (+) / crosshair yap.</summary>
        public bool UseCrosshairCursor { get; set; } = false;

        /// <summary>Isı haritası kısayol tuşu (tek karakter, örn. h).</summary>
        public string HeatmapShortcut { get; set; } = "h";

        /// <summary>WFS nokta katmanında kümeleme (cluster) kullanılsın mı.</summary>
        public bool IsClusteringEnabled { get; set; } = false;

        /// <summary>Çizim sırasında geodezik ölçüm tooltip'i gösterilsin mi.</summary>
        public bool ShowMeasurements { get; set; } = true;

        /// <summary>
        /// Son güncelleme veya profil değişikliğinin UTC zaman damgası.
        /// BaseEntity.CreatedAt ilk oluşturma zamanını tutar; bu alan son değişiklikleri izler.
        /// </summary>
        public DateTime? ModifiedDate { get; set; } = DateTime.UtcNow;

        /// <summary>Kullanıcının haritaya eklediği nokta geometrileri.</summary>
        public ICollection<PointData> Points { get; set; } = new List<PointData>();

        /// <summary>Kullanıcının haritaya eklediği çizgi geometrileri.</summary>
        public ICollection<LineData> Lines { get; set; } = new List<LineData>();

        /// <summary>Kullanıcının haritaya eklediği poligon geometrileri.</summary>
        public ICollection<PolygonData> Polygons { get; set; } = new List<PolygonData>();

        /// <summary>Kullanıcının eklediği POI (Point of Interest) kayıtları.</summary>
        public ICollection<Poi> Pois { get; set; } = new List<Poi>();

        /// <summary>Kullanıcı-Rol Çoka-Çok ilişki koleksiyonu.</summary>
        public ICollection<UserRole> UserRoles { get; set; } = new List<UserRole>();

        /// <summary>Kullanıcıya doğrudan atanan özel yetkiler (rol dışı).</summary>
        public ICollection<UserPermission> UserPermissions { get; set; } = new List<UserPermission>();
    }
}
