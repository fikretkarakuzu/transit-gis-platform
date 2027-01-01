namespace MapApp.API.Routing
{
    /// <summary>Çok modlu (yürüme + otobüs) yol tarifi motoru.</summary>
    public interface ITransitRoutingService
    {
        /// <summary>
        /// Noktaları sırayla zincirleyerek her bacak için minimum süreli rotayı bulur.
        /// </summary>
        Task<TransitRouteResult> GetDirections(IReadOnlyList<GeoCoord> points);

        /// <summary>
        /// Tek merkezden birden fazla hedefe minimum seyahat sürelerini (dakika) hesaplar.
        /// Anahtar = caller'ın verdiği destination key.
        /// </summary>
        Task<IReadOnlyDictionary<string, double>> GetTravelTimesFromOriginAsync(
            GeoCoord origin,
            IReadOnlyList<(string Key, GeoCoord Coord)> destinations);
    }
}
