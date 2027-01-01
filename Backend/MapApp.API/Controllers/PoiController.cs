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
    /// POI kategori ağacı ve Point of Interest CRUD / arama uç noktaları.
    /// Okuma: yetkili tüm roller. Yazma/silme: cbsadmin ve cbsoperator (ownership kurallarıyla).
    /// </summary>
    [Route("api/poi")]
    [ApiController]
    [Authorize]
    public class PoiController : ControllerBase
    {
        private readonly IPoiService _poiService;
        private readonly ILogger<PoiController> _logger;

        public PoiController(IPoiService poiService, ILogger<PoiController> logger)
        {
            _poiService = poiService;
            _logger = logger;
        }

        // --- Kategori ---

        /// <summary>POI kategori ağacını (kök → çocuklar) döner.</summary>
        [HttpGet("categories")]
        public async Task<IActionResult> GetCategoryTree()
        {
            try
            {
                var result = await _poiService.GetCategoryTreeAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/poi/categories beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Yeni ana veya alt kategori oluşturur.</summary>
        [HttpPost("categories")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> CreateCategory([FromBody] CreatePoiCategoryRequest request)
        {
            try
            {
                var result = await _poiService.CreateCategoryAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /api/poi/categories beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Mevcut kategoriyi günceller.</summary>
        [HttpPut("categories/{id:int}")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> UpdateCategory(int id, [FromBody] UpdatePoiCategoryRequest request)
        {
            try
            {
                var result = await _poiService.UpdateCategoryAsync(id, request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "PUT /api/poi/categories/{Id} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Kategoriyi soft-delete eder (alt kategori / bağlı POI yoksa).</summary>
        [HttpDelete("categories/{id:int}")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> DeleteCategory(int id)
        {
            try
            {
                var result = await _poiService.DeleteCategoryAsync(id);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DELETE /api/poi/categories/{Id} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        // --- POI ---

        /// <summary>
        /// POI listesi — cbsadmin / cbsoperator / cbsuser için tüm kayıtlar (UserId filtresi yok).
        /// Geriye dönük uyumluluk: userId / allUsers query parametreleri yok sayılır.
        /// </summary>
        [HttpGet]
        public async Task<IActionResult> GetPois(
            [FromQuery] int? userId = null,
            [FromQuery] bool allUsers = false)
        {
            try
            {
                var result = await _poiService.GetPoisAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/poi beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Arama çubuğu: Name veya PoiCategory.Name üzerinde ILIKE.
        /// Döner: Id, Name, CategoryName, X/Y (EPSG:4326) ve Wkt.
        /// </summary>
        [HttpGet("search")]
        public async Task<IActionResult> SearchPois([FromQuery] string query)
        {
            try
            {
                var result = await _poiService.SearchPoisAsync(query);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/poi/search beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Tek POI detayı — okuma tüm yetkili rollere açıktır.</summary>
        [HttpGet("{id:int}")]
        public async Task<IActionResult> GetPoi(int id)
        {
            try
            {
                var result = await _poiService.GetPoiByIdAsync(id);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /api/poi/{Id} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Yeni POI kaydı oluşturur (WKT Point, EPSG:4326).
        /// Kaydın sahibi JWT'deki kullanıcıdır; istemciden kullanıcı Id'si alınmaz.
        /// </summary>
        [HttpPost]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> CreatePoi([FromBody] CreatePoiRequest request)
        {
            try
            {
                var actorUserId = GetCurrentUserId();
                if (!actorUserId.HasValue)
                    return Unauthorized(new { message = "Geçersiz oturum. Kullanıcı kimliği çözülemedi." });

                var result = await _poiService.CreatePoiAsync(request, actorUserId.Value);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /api/poi beklenmeyen hata.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// POI günceller. cbsuser engellenir.
        /// cbsadmin: serbest; cbsoperator: yalnızca kendi kaydı (JWT UserId).
        /// </summary>
        [HttpPut("{id:int}")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> UpdatePoi(int id, [FromBody] UpdatePoiRequest request)
        {
            try
            {
                var actorUserId = GetCurrentUserId();
                if (!actorUserId.HasValue)
                    return Unauthorized(new { message = "Geçersiz oturum. Kullanıcı kimliği çözülemedi." });

                var result = await _poiService.UpdatePoiAsync(id, request, actorUserId.Value);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "PUT /api/poi/{Id} beklenmeyen hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// POI soft-delete. cbsuser engellenir.
        /// cbsadmin: serbest; cbsoperator: yalnızca kendi kaydı (JWT UserId).
        /// </summary>
        [HttpDelete("{id:int}")]
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task<IActionResult> DeletePoi(int id)
        {
            try
            {
                var actorUserId = GetCurrentUserId();
                if (!actorUserId.HasValue)
                    return Unauthorized(new { message = "Geçersiz oturum. Kullanıcı kimliği çözülemedi." });

                var result = await _poiService.DeletePoiAsync(id, actorUserId.Value);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DELETE /api/poi/{Id} beklenmeyen hata.", id);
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
