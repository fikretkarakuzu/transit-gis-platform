using MapApp.API.DTOs;
using MapApp.API.Services;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>Ulaşılabilirlik — ızgara yüzeyi (heatmap) + izole POI listesi.</summary>
    public interface IReachabilityAnalysisService
    {
        /// <summary>Eski halka noktaları (deprecated).</summary>
        Task<MapServiceResult<List<double[]>>> GetReachablePointsAsync(
            double lat,
            double lon,
            int minutes,
            string mode,
            CancellationToken cancellationToken = default);

        /// <summary>Eski POI+durak birleşik yanıt (deprecated).</summary>
        Task<MapServiceResult<List<ReachablePoiResponse>>> GetReachablePoisAsync(
            double lat,
            double lon,
            int minutes,
            string mode,
            CancellationToken cancellationToken = default);

        /// <summary>
        /// Mekânsal ızgara + OSRM table → süre sınırı içindeki yüzey noktaları (heatmap kaynağı).
        /// </summary>
        Task<MapServiceResult<List<ReachabilitySurfacePoint>>> GetReachabilitySurfaceAsync(
            double lat,
            double lon,
            int minutes,
            string mode,
            CancellationToken cancellationToken = default);

        /// <summary>
        /// Yalnızca POI listesi (panel) — haritaya çizilmez. OSRM walk ile süre teyidi.
        /// </summary>
        Task<MapServiceResult<List<ReachablePoiListItem>>> GetReachablePoisListAsync(
            double lat,
            double lon,
            int minutes,
            CancellationToken cancellationToken = default);
    }
}
