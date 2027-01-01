using MapApp.API.DTOs;
using MapApp.API.Services;
using MapApp.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MapApp.API.Controllers
{
    /// <summary>
    /// Konum Analizi (Suitability Analysis) uç noktaları — tüm oturum açmış roller.
    /// </summary>
    [Route("api/analysis")]
    [ApiController]
    [Authorize]
    public class AnalysisController : ControllerBase
    {
        private readonly ISuitabilityAnalysisService _suitabilityAnalysisService;
        private readonly IReachabilityAnalysisService _reachabilityAnalysisService;
        private readonly IMultiModalReachabilityService _multiModalReachabilityService;
        private readonly ICoverageBlindSpotService _coverageBlindSpotService;
        private readonly ILogger<AnalysisController> _logger;

        public AnalysisController(
            ISuitabilityAnalysisService suitabilityAnalysisService,
            IReachabilityAnalysisService reachabilityAnalysisService,
            IMultiModalReachabilityService multiModalReachabilityService,
            ICoverageBlindSpotService coverageBlindSpotService,
            ILogger<AnalysisController> logger)
        {
            _suitabilityAnalysisService = suitabilityAnalysisService;
            _reachabilityAnalysisService = reachabilityAnalysisService;
            _multiModalReachabilityService = multiModalReachabilityService;
            _coverageBlindSpotService = coverageBlindSpotService;
            _logger = logger;
        }

        /// <summary>
        /// Hedef poligon + kategori ağırlıklarıyla poligon içindeki POI'leri döner.
        /// </summary>
        [HttpPost("suitability")]
        public async Task<IActionResult> RunSuitabilityAnalysis([FromBody] SuitabilityAnalysisRequest request)
        {
            try
            {
                var result = await _suitabilityAnalysisService.RunSuitabilityAnalysisAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /api/analysis/suitability beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// OSRM Table ile verilen sürede erişilebilir halka noktalarını [lon, lat] olarak döner.
        /// mode: walk | transit
        /// </summary>
        [HttpGet("reachable-points")]
        public async Task<IActionResult> GetReachablePoints(
            [FromQuery] double lat,
            [FromQuery] double lon,
            [FromQuery] int minutes = 15,
            [FromQuery] string mode = "walk",
            CancellationToken cancellationToken = default)
        {
            try
            {
                var result = await _reachabilityAnalysisService.GetReachablePointsAsync(
                    lat, lon, minutes, mode, cancellationToken);
                return ToActionResult(result);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/analysis/reachable-points beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Merkeze yakın POI/duraklar için gerçek seyahat süresi (OSRM walk / Dijkstra transit).
        /// </summary>
        [HttpGet("reachable-pois")]
        public async Task<IActionResult> GetReachablePois(
            [FromQuery] double lat,
            [FromQuery] double lon,
            [FromQuery] int minutes = 15,
            [FromQuery] string mode = "walk",
            CancellationToken cancellationToken = default)
        {
            try
            {
                var result = await _reachabilityAnalysisService.GetReachablePoisAsync(
                    lat, lon, minutes, mode, cancellationToken);
                return ToActionResult(result);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/analysis/reachable-pois beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Zaman-mekân flood fill: Base Walk → Transit Hop → Terminal Walk.
        /// Dönen grid noktaları heatmap yüzeyidir (POI içermez).
        /// </summary>
        [HttpGet("reachability-surface")]
        public async Task<IActionResult> GetReachabilitySurface(
            [FromQuery] double lat,
            [FromQuery] double lon,
            [FromQuery] int minutes = 15,
            [FromQuery] string mode = "walk",
            CancellationToken cancellationToken = default)
        {
            try
            {
                var result = await _multiModalReachabilityService.CalculateSurfaceAsync(
                    lat, lon, minutes, mode, cancellationToken);
                return ToActionResult(result);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/analysis/reachability-surface beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Panel listesi — yalnızca POI; haritaya çizilmez.
        /// </summary>
        [HttpGet("reachable-pois-list")]
        public async Task<IActionResult> GetReachablePoisList(
            [FromQuery] double lat,
            [FromQuery] double lon,
            [FromQuery] int minutes = 15,
            CancellationToken cancellationToken = default)
        {
            try
            {
                var result = await _reachabilityAnalysisService.GetReachablePoisListAsync(
                    lat, lon, minutes, cancellationToken);
                return ToActionResult(result);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/analysis/reachable-pois-list beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Viewport BBOX (EPSG:4326) içindeki kapsanan duraklar + 400 m dışındaki kör nokta POI'ler.
        /// </summary>
        [HttpGet("coverage-blindspots")]
        public async Task<IActionResult> GetCoverageBlindSpots(
            [FromQuery] double minLon,
            [FromQuery] double minLat,
            [FromQuery] double maxLon,
            [FromQuery] double maxLat,
            CancellationToken cancellationToken = default)
        {
            try
            {
                var result = await _coverageBlindSpotService.GetCoverageBlindSpotsAsync(
                    minLon, minLat, maxLon, maxLat, cancellationToken);
                return ToActionResult(result);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/analysis/coverage-blindspots beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        private IActionResult ToActionResult<T>(MapServiceResult<T> result)
        {
            if (result.IsSuccess)
                return StatusCode(result.StatusCode, result.Data);

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }
    }
}
