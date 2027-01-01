namespace MapApp.API.DTOs
{
    /// <summary>
    /// WKT listesi döndüren endpoint'lerin ortak yanıt yapısı (get-user-drawings).
    /// </summary>
    public class DrawingsWktResponse
    {
        public List<string> Points { get; set; } = new();
        public List<string> Lines { get; set; } = new();
        public List<string> Polygons { get; set; } = new();
    }

    /// <summary>
    /// Aktif oturum çizimlerini renk ve kimlik bilgisiyle döndüren zengin yanıt (get-active-drawings).
    /// </summary>
    public class ActiveDrawingsResponse
    {
        public List<ActiveDrawingItemDto> Points { get; set; } = new();
        public List<ActiveDrawingItemDto> Lines { get; set; } = new();
        public List<ActiveDrawingItemDto> Polygons { get; set; } = new();
    }

    /// <summary>
    /// Geometri kaydı başarılı olduğunda dönen yanıt.
    /// Poligon kayıtlarında mekansal analiz sonuçları da bu DTO ile frontend'e iletilir.
    /// </summary>
    public class SaveGeometryResponse
    {
        public string Message { get; set; } = "Kayıt başarılı";
        public string Type { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;

        // Kaydedilen kaydın veritabanı Id'si (poligon tıklama analizi için)
        public int? SavedId { get; set; }

        // Poligon içindeki envanter sayıları — yalnızca Type == "Polygon" iken dolu gelir
        public int EncounteredPointCount { get; set; }
        public int EncounteredLineCount { get; set; }
        public int EncounteredPolygonCount { get; set; }

        /// <summary>Poligon ile kesişen POI sayısı.</summary>
        public int EncounteredPoiCount { get; set; }
    }

    /// <summary>
    /// Kayıtlı bir poligon için anlık mekansal analiz (spatial join) sonucu.
    /// </summary>
    public class PolygonAnalysisResponse
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Color { get; set; } = string.Empty;
        public int EncounteredPointCount { get; set; }
        public int EncounteredLineCount { get; set; }
        public int EncounteredPolygonCount { get; set; }

        /// <summary>Poligon ile kesişen POI sayısı.</summary>
        public int EncounteredPoiCount { get; set; }
    }

    /// <summary>
    /// Oturum temizleme işleminin sonucu.
    /// </summary>
    public class ClearSessionResponse
    {
        public string Message { get; set; } = "Oturum çizimleri silindi";
        public int DeletedCount { get; set; }
    }

    /// <summary>
    /// Tüm arşiv çizimlerini liste halinde döndüren yanıt.
    /// </summary>
    public class DrawingArchiveResponse
    {
        public List<DrawingArchiveItemDto> Drawings { get; set; } = new();
    }

    /// <summary>
    /// Tekil çizim silme işleminin sonucu.
    /// </summary>
    public class DeleteDrawingResponse
    {
        public string Message { get; set; } = "Çizim silindi";
    }

    /// <summary>
    /// Çizimleri aktif oturumdan ayırma işleminin sonucu (SessionId sıfırlanır, arşivde kalır).
    /// </summary>
    public class RemoveFromSessionResponse
    {
        public string Message { get; set; } = "Çizimler oturumdan çıkarıldı";
        public int DetachedCount { get; set; }
    }

    /// <summary>
    /// Arşivden haritaya geri getirilen çizimin aktif oturuma bağlanma sonucu.
    /// </summary>
    public class AttachToSessionResponse
    {
        public string Message { get; set; } = "Çizim oturuma bağlandı";
        public int DrawingId { get; set; }
        public string SessionId { get; set; } = string.Empty;
    }
}
