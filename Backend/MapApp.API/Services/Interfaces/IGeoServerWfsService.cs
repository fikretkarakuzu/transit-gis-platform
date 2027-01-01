using MapApp.API.DTOs;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>
    /// GeoServer WFS GetFeature isteklerini yöneten servis sözleşmesi.
    /// Yalnızca harita tıklama etkileşimi için kullanılır; arşiv listesi EF Core üzerinden gelir.
    /// </summary>
    public interface IGeoServerWfsService
    {
        /// <summary>
        /// Verilen BBOX içindeki feature'ları WFS ile sorgular; GeoJSON döner.
        /// </summary>
        Task<WfsGeoJsonResponse> GetFeaturesInBboxAsync(
            int userId,
            double minX,
            double minY,
            double maxX,
            double maxY,
            CancellationToken cancellationToken = default);

        /// <summary>
        /// Dinamik CQL filtresi ile tek katmandan feature sorgular (mekânsal sorgu builder).
        /// </summary>
        Task<WfsGeoJsonResponse> GetFeaturesByCqlAsync(
            string typeName,
            string cqlFilter,
            int maxFeatures = 100,
            CancellationToken cancellationToken = default);
    }
}
