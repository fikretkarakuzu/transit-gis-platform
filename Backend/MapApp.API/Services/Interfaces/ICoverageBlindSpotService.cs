using MapApp.API.DTOs;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>Durak kapsamı ve 400 m dışındaki kör nokta POI analizi.</summary>
    public interface ICoverageBlindSpotService
    {
        /// <summary>
        /// BBOX içindeki durakları ve hiçbir durağa ~400 m yakın olmayan POI'leri döner.
        /// </summary>
        Task<MapServiceResult<CoverageBlindSpotResponse>> GetCoverageBlindSpotsAsync(
            double minLon,
            double minLat,
            double maxLon,
            double maxLat,
            CancellationToken cancellationToken = default);
    }
}
