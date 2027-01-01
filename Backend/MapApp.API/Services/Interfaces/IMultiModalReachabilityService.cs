using MapApp.API.DTOs;
using MapApp.API.Services;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>
    /// Zaman-mekân ağacı (flood fill): Base Walk → Transit Hop → Terminal Walk.
    /// </summary>
    public interface IMultiModalReachabilityService
    {
        /// <summary>
        /// Grid yüzey noktalarının minimum ulaşım sürelerini hesaplar.
        /// </summary>
        Task<MapServiceResult<List<ReachabilitySurfacePoint>>> CalculateSurfaceAsync(
            double lat,
            double lon,
            int minutes,
            string mode,
            CancellationToken cancellationToken = default);
    }
}
