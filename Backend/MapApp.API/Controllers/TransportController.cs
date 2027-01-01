using System.Security.Claims;
using MapApp.API.Constants;
using MapApp.API.DTOs;
using MapApp.API.Services;
using MapApp.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MapApp.API.Controllers
{
    /// <summary>
    /// Ulaşım güzergahı / durak uç noktaları.
    /// Yazma: cbsadmin, cbsoperator, Sistem Yöneticisi. Okuma: oturum açmış tüm roller.
    /// </summary>
    [Route("api/transport")]
    [ApiController]
    [Authorize]
    public class TransportController : ControllerBase
    {
        private readonly ITransportService _transportService;
        private readonly ILogger<TransportController> _logger;

        public TransportController(
            ITransportService transportService,
            ILogger<TransportController> logger)
        {
            _transportService = transportService;
            _logger = logger;
        }

        /// <summary>
        /// Güzergah + durakları tek transaction ile kaydeder (bulk / sepet).
        /// </summary>
        [HttpPost("route-bulk")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> CreateRouteBulk([FromBody] RouteBulkCreateRequest request)
        {
            try
            {
                var result = await _transportService.CreateRouteBulkAsync(request, GetCurrentUserId());
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /api/transport/route-bulk beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Silinmemiş tüm güzergahları duraklarıyla (OrderIndex sıralı) döner.
        /// </summary>
        [HttpGet("routes")]
        public async Task<IActionResult> GetAllRoutes()
        {
            try
            {
                var result = await _transportService.GetAllRoutesAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/transport/routes beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Mevcut güzergaha tekil durak ekler.
        /// </summary>
        [HttpPost("station")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> AddStation([FromBody] StationCreateRequest request)
        {
            try
            {
                var result = await _transportService.AddStationAsync(request, GetCurrentUserId());
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /api/transport/station beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Güzergah durak sırasını günceller.
        /// </summary>
        [HttpPut("route/{id:int}/reorder")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> ReorderStations(int id, [FromBody] RouteReorderRequest request)
        {
            try
            {
                var result = await _transportService.ReorderStationsAsync(id, request, GetCurrentUserId());
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "PUT /api/transport/route/{RouteId}/reorder beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Tek güzergahı duraklarıyla döner.</summary>
        [HttpGet("route/{id:int}")]
        public async Task<IActionResult> GetRouteById(int id)
        {
            try
            {
                var result = await _transportService.GetRouteByIdAsync(id);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/transport/route/{RouteId} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Güzergah + durakları tek transaction ile günceller (admin modal / pop-up).
        /// </summary>
        [HttpPut("route/{id:int}")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> UpdateRouteFull(int id, [FromBody] RouteFullUpdateRequest request)
        {
            try
            {
                var result = await _transportService.UpdateRouteFullAsync(id, request, GetCurrentUserId());
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "PUT /api/transport/route/{RouteId} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Durak soft-delete.</summary>
        [HttpDelete("station/{id:int}")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> DeleteStation(int id)
        {
            try
            {
                var result = await _transportService.DeleteStationAsync(id, GetCurrentUserId());
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DELETE /api/transport/station/{StationId} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Güzergah soft-delete — bağlı duraklar dahil.</summary>
        [HttpDelete("route/{id:int}")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> DeleteRoute(int id)
        {
            try
            {
                var result = await _transportService.DeleteRouteAsync(id, GetCurrentUserId());
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DELETE /api/transport/route/{RouteId} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// OSRM ile üretilen yol geometrisini güzergahın OsrmRouteGeom kolonuna kaydeder.
        /// </summary>
        [HttpPost("route/{id:int}/update-osrm-route")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> UpdateOsrmRoute(int id, [FromBody] UpdateOsrmRouteRequest request)
        {
            try
            {
                var result = await _transportService.UpdateOsrmRouteAsync(id, request, GetCurrentUserId());
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /api/transport/route/{RouteId}/update-osrm-route beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>JWT NameIdentifier / sub claim'inden aktif kullanıcı Id'si.</summary>
        private int? GetCurrentUserId()
        {
            var raw = User.FindFirstValue(ClaimTypes.NameIdentifier)
                      ?? User.FindFirstValue("sub");

            return int.TryParse(raw, out var userId) ? userId : null;
        }

        private IActionResult ToActionResult<T>(MapServiceResult<T> result)
        {
            if (result.IsSuccess)
                return StatusCode(result.StatusCode, result.Data);

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }
    }
}
