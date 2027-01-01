using MapApp.API.Routing;
using Microsoft.AspNetCore.Mvc;

namespace MapApp.API.Controllers
{
    /// <summary>
    /// FAZ 1 — Çok modlu yol tarifi (Transit routing) uç noktaları.
    /// Test için yetkilendirme yok.
    /// </summary>
    [Route("api/routing")]
    [ApiController]
    public class RoutingController : ControllerBase
    {
        private readonly ITransitRoutingService _routingService;
        private readonly ILogger<RoutingController> _logger;

        public RoutingController(
            ITransitRoutingService routingService,
            ILogger<RoutingController> logger)
        {
            _routingService = routingService;
            _logger = logger;
        }

        /// <summary>
        /// Çok noktalı yol tarifi — A → ara noktalar → B.
        /// </summary>
        [HttpPost("directions")]
        public async Task<IActionResult> GetDirections([FromBody] RoutingDirectionsRequest request)
        {
            if (request?.Points == null || request.Points.Count < 2)
                return BadRequest(new { message = "En az iki nokta gönderilmelidir." });

            try
            {
                var result = await _routingService.GetDirections(request.Points);

                if (result.Steps.Count == 0)
                {
                    return NotFound(new
                    {
                        message = result.Message ?? "Rota bulunamadı.",
                        totalDurationMinutes = 0,
                        totalDistanceMeters = 0,
                        steps = Array.Empty<object>(),
                    });
                }

                return Ok(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /api/routing/directions beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }
    }
}
