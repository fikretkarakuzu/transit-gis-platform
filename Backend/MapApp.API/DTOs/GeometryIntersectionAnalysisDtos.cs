using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// Kayıtlı bir geometrinin WKT'si ile kesişen envanter analizi isteği.
    /// ExcludeDrawingId + ExcludeGeometryType ile sorgulanan nesnenin kendisi sonuçtan çıkarılır.
    /// </summary>
    public class GeometryIntersectionAnalysisRequest
    {
        public string WktString { get; set; } = string.Empty;
        /// <summary>JWT'den atanır; istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }

        /// <summary>Sonuçtan hariç tutulacak kaynak çizim Id'si (kendi kendini sayma bug'unu önler).</summary>
        public int ExcludeDrawingId { get; set; }

        /// <summary>Hariç tutulacak geometri tipi: Point, LineString veya Polygon.</summary>
        public string ExcludeGeometryType { get; set; } = string.Empty;
    }

    /// <summary>Kesişen tek bir envanter öğesinin özet bilgisi.</summary>
    public class IntersectionEncounterItemDto
    {
        public string Name { get; set; } = string.Empty;

        /// <summary>Point, LineString, Polygon veya Poi</summary>
        public string Type { get; set; } = string.Empty;
    }

    /// <summary>
    /// Detaylı kesişim analizi yanıtı — sayaçlar ve isim/tür listesi birlikte döner.
    /// </summary>
    public class GeometryIntersectionAnalysisResponse
    {
        public int EncounteredPointCount { get; set; }
        public int EncounteredLineCount { get; set; }
        public int EncounteredPolygonCount { get; set; }

        /// <summary>Kesişen POI sayısı.</summary>
        public int EncounteredPoiCount { get; set; }

        public List<IntersectionEncounterItemDto> Items { get; set; } = new();
    }
}
