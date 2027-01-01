namespace MapApp.API.DTOs
{
    /// <summary>
    /// Aktif oturumda haritaya yüklenecek tek bir çizim kaydının tam öznitelik bilgisi.
    /// WKT ile birlikte renk ve kimlik bilgisi taşır; refresh sonrası doğru stil için kullanılır.
    /// </summary>
    public class ActiveDrawingItemDto
    {
        public int Id { get; set; }
        public string GeometryType { get; set; } = string.Empty;
        public string Wkt { get; set; } = string.Empty;
        public string Color { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
    }
}
