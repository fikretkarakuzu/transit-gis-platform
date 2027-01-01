namespace MapApp.API.Models.Common
{
    /// <summary>
    /// Tüm ana veritabanı entity'leri için ortak temel sınıf (abstract base class).
    /// Kurumsal standartlara uygun olarak birincil anahtar (Id), oluşturulma zamanı (CreatedAt),
    /// aktiflik durumu (IsActive) ve yumuşak silme bayrağı (IsDeleted) bu sınıfta merkezi olarak tanımlanır.
    /// PostgreSQL sequence ile kimlik üretimi ve global query filter (soft delete) AppDbContext üzerinden yapılandırılır.
    /// </summary>
    public abstract class BaseEntity
    {
        /// <summary>
        /// Birincil anahtar. PostgreSQL sequence (dizi) nesnesinden otomatik üretilir;
        /// IDENTITY (otomatik artan sütun) yerine nextval('..._Id_Seq') kullanılır.
        /// </summary>
        public int Id { get; set; }

        /// <summary>
        /// Kaydın veritabanına ilk eklendiği UTC zaman damgası.
        /// Yeni kayıtlarda varsayılan değer DateTime.UtcNow'dur.
        /// </summary>
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        /// <summary>
        /// Kaydın sistemde aktif olup olmadığını belirtir.
        /// Pasif kayıtlar iş kurallarına göre listelenmeyebilir veya düzenlenemeyebilir.
        /// </summary>
        public bool IsActive { get; set; } = true;

        /// <summary>
        /// Yumuşak silme (soft delete) bayrağı.
        /// true ise kayıt fiziksel olarak silinmez; global query filter ile sorgulardan gizlenir.
        /// </summary>
        public bool IsDeleted { get; set; } = false;
    }
}
