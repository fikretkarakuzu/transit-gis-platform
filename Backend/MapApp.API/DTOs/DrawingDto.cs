namespace MapApp.API.DTOs
{
    /// <summary>
    /// Admin Genel Bakış — tüm geometri tablolarından birleştirilmiş çizim kaydı.
    /// </summary>
    public class DrawingDto
    {
        public int Id { get; set; }
        public string GeometryType { get; set; } = string.Empty;
        public string OwnerName { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public bool IsDeleted { get; set; }
        public string GeometryName { get; set; } = string.Empty;
        public string? Coordinates { get; set; }
        public string ColorCode { get; set; } = "#3388ff";
    }
}
