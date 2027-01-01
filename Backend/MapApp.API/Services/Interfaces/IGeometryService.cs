using MapApp.API.DTOs;
using MapApp.API.Services;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>
    /// Geometri çizimlerinin yaşam döngüsünü yöneten servis sözleşmesi.
    /// Kaydetme, güncelleme, silme, oturum bağlama/ayırma ve çizim listeleme
    /// işlemlerini tek bir sorumluluk alanında toplar (Single Responsibility).
    /// </summary>
    public interface IGeometryService
    {
        /// <summary>Yeni bir geometri çizimini veritabanına kaydeder.</summary>
        Task<MapServiceResult<SaveGeometryResponse>> SaveGeometryAsync(GeometrySaveRequest request);

        /// <summary>Mevcut bir çizimin isim/renk özniteliklerini günceller; WktString doluysa geometriyi de günceller.</summary>
        Task<MapServiceResult<SaveGeometryResponse>> UpdateGeometryAsync(int id, GeometryUpdateRequest request);

        /// <summary>Belirtilen oturuma ait tüm çizimleri soft-delete yapar.</summary>
        Task<MapServiceResult<ClearSessionResponse>> ClearSessionAsync(SessionClearRequest request);

        /// <summary>Aktif oturumdaki (sessionId) silinmemiş çizimleri öznitelikleriyle getirir.</summary>
        Task<MapServiceResult<ActiveDrawingsResponse>> GetActiveDrawingsAsync(int userId, string sessionId);

        /// <summary>Kullanıcının tüm silinmemiş çizimlerini WKT listesi olarak getirir.</summary>
        Task<MapServiceResult<DrawingsWktResponse>> GetUserDrawingsAsync(int userId);

        /// <summary>
        /// Arşiv paneli için kullanıcının çizimlerini sunucu tarafında filtreleyip sıralayarak getirir.
        /// search: isimde arama; types: virgülle ayrılmış türler (Point,Line,Polygon);
        /// sortBy: "date" | "name"; sortDir: "asc" | "desc".
        /// </summary>
        Task<MapServiceResult<DrawingArchiveResponse>> GetAllDrawingsAsync(
            int userId,
            string? search = null,
            string? types = null,
            string? sortBy = null,
            string? sortDir = null);

        /// <summary>
        /// Tıklanan koordinat etrafında GeoServer WFS ile feature sorgular; GeoJSON döner.
        /// </summary>
        Task<MapServiceResult<WfsGeoJsonResponse>> GetFeaturesAtCoordinateAsync(FeaturesAtCoordinateRequest request);

        /// <summary>
        /// Mekânsal sorgu builder — dinamik CQL filtresi ile GeoServer WFS proxy.
        /// Çizim katmanlarında sonuçlar userId'nin kendi kayıtlarıyla sınırlanır.
        /// </summary>
        Task<MapServiceResult<WfsGeoJsonResponse>> GetFeaturesByCqlAsync(
            int userId,
            string typeName,
            string cqlFilter,
            int maxFeatures = 100);

        /// <summary>Belirli bir çizim kaydını türüne göre soft-delete eder.</summary>
        Task<MapServiceResult<DeleteDrawingResponse>> DeleteDrawingAsync(DeleteDrawingRequest request);

        /// <summary>
        /// Oturuma bağlı çizimlerin SessionId alanını sıfırlar; kayıt arşivde kalır, aktif oturumdan düşer.
        /// </summary>
        Task<MapServiceResult<RemoveFromSessionResponse>> RemoveFromSessionAsync(SessionClearRequest request);

        /// <summary>
        /// Arşivdeki bir çizimin SessionId alanını güncelleyerek aktif oturuma bağlar.
        /// </summary>
        Task<MapServiceResult<AttachToSessionResponse>> AttachToSessionAsync(AttachToSessionRequest request);
    }
}
