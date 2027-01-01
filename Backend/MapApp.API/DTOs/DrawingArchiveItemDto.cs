namespace MapApp.API.DTOs
{
    /// <summary>
    /// Sorgulama ve Arşiv paneli için tek bir çizim kaydının özet bilgisini taşır.
    /// </summary>
    public class DrawingArchiveItemDto
    {
        public int Id { get; set; }
        public string GeometryType { get; set; } = string.Empty;
        public string Type { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Color { get; set; } = string.Empty;
        public string Wkt { get; set; } = string.Empty;

        /// <summary>Kaydın oluşturulma tarihi (entity.CreatedDate).</summary>
        public DateTime CreatedDate { get; set; }

        /// <summary>
        /// Geriye dönük uyumluluk: CreatedDate ile aynı değeri taşır.
        /// Yeni istemciler CreatedDate alanını kullanmalıdır.
        /// </summary>
        public DateTime? Date { get; set; }
    }
}
