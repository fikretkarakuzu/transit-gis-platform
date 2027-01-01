using MapApp.API.DTOs;
using MapApp.API.Services;
using NetTopologySuite.Geometries;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>
    /// Mekansal analiz ve poligon kesişim envanter sorgularını yöneten servis sözleşmesi.
    /// Tüm sorgular PostGIS ST_Intersects (NetTopologySuite Intersects) kullanır.
    /// </summary>
    public interface ISpatialAnalysisService
    {
        /// <summary>
        /// Belirli bir poligon Id'si için anlık envanter kesişim analizi yapar ve sayıları döndürür.
        /// </summary>
        Task<MapServiceResult<PolygonAnalysisResponse>> AnalyzePolygonAsync(int polygonId, int userId);

        /// <summary>Seçili poligonla kesişen aktif noktaları WKT listesi olarak getirir.</summary>
        Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPointsInsidePolygonAsync(int polygonId, int userId, string? sessionId = null);

        /// <summary>Seçili poligonla kesişen/içinde kalan aktif çizgileri WKT listesi olarak getirir.</summary>
        Task<MapServiceResult<InventoryInsidePolygonResponse>> GetLinesInsidePolygonAsync(int polygonId, int userId, string? sessionId = null);

        /// <summary>Seçili poligonla kesişen diğer aktif poligonları WKT listesi olarak getirir.</summary>
        Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPolygonsInsidePolygonAsync(int polygonId, int userId, string? sessionId = null);

        /// <summary>
        /// Verilen poligon geometrisi ile kesişen nokta/çizgi/poligon/POI envanterini sayar (ST_Intersects).
        /// GeometryService poligon kaydı sırasında bu metodu çağırarak anlık analiz sonucu üretir.
        /// </summary>
        Task<(int PointCount, int LineCount, int PolygonCount, int PoiCount)> CountInventoryInPolygonAsync(
            Geometry polygonGeom, int userId, int currentPolygonId);

        /// <summary>Ham WKT poligonu ile kesişen envanter sayılarını döndürür (geçici analiz bölgesi).</summary>
        Task<MapServiceResult<PolygonAnalysisResponse>> AnalyzeTemporaryWktAsync(WktAnalysisRequest request);

        /// <summary>Ham WKT ile kesişen/içinde kalan noktaları getirir.</summary>
        Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPointsByWktAsync(WktAnalysisRequest request);

        /// <summary>Ham WKT ile kesişen çizgileri getirir.</summary>
        Task<MapServiceResult<InventoryInsidePolygonResponse>> GetLinesByWktAsync(WktAnalysisRequest request);

        /// <summary>Ham WKT ile kesişen/içinde kalan poligonları getirir.</summary>
        Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPolygonsByWktAsync(WktAnalysisRequest request);

        /// <summary>
        /// Kayıtlı geometri WKT'si ile kesişen envanteri detaylı liste olarak döner.
        /// Sorgulanan nesnenin kendisi ExcludeDrawingId ile sonuçtan çıkarılır.
        /// </summary>
        Task<MapServiceResult<GeometryIntersectionAnalysisResponse>> AnalyzeGeometryIntersectionsAsync(
            GeometryIntersectionAnalysisRequest request);
    }
}
