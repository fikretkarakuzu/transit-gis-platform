using System.ComponentModel.DataAnnotations.Schema;

namespace MapApp.API.Models.Entities
{
    /// <summary>
    /// Admin paneli "Son İşlemler" ekranında listelenen sistem aktivite kaydı.
    /// Geometri oluşturma/silme ve kullanıcı girişi gibi olaylar burada tutulur.
    /// </summary>
    [Table("system_logs")]
    public class SystemLog
    {
        public int Id { get; set; }

        /// <summary>İşlem kategorisi — örn. Polygon, Line, Point, User.</summary>
        public string ActionType { get; set; } = string.Empty;

        /// <summary>İnsan okunabilir işlem adı — örn. Çizim Oluşturuldu.</summary>
        public string ActionName { get; set; } = string.Empty;

        /// <summary>İşlemi gerçekleştiren kullanıcı adı.</summary>
        public string Username { get; set; } = string.Empty;

        /// <summary>Geometri işlemlerinde çizim adı; kullanıcı işlemlerinde opsiyonel ek bilgi.</summary>
        public string? GeometryName { get; set; }

        /// <summary>Koordinat dizisi JSON formatında (ör. [[32.12,39.45],...]).</summary>
        public string? Coordinates { get; set; }

        /// <summary>Geometri rengi hex kodu — örn. #FF0000.</summary>
        public string? ColorCode { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    }
}
