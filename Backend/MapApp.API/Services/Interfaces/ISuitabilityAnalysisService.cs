using MapApp.API.DTOs;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>Konum Analizi (Suitability Analysis) — poligon içi ağırlıklı POI sorgusu.</summary>
    public interface ISuitabilityAnalysisService
    {
        /// <summary>
        /// Verilen WKT poligon ile kesişen ve kriter kategorilerindeki POI'leri
        /// kullanıcı ağırlıklarıyla birlikte döner.
        /// </summary>
        Task<MapServiceResult<List<SuitabilityPoiResponse>>> RunSuitabilityAnalysisAsync(
            SuitabilityAnalysisRequest request);
    }
}
