using MapApp.API.DTOs;
using MapApp.API.Services;
using MapApp.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MapApp.API.Controllers
{
    /// <summary>
    /// Harita API uç noktaları.
    /// Bu sınıf yalnızca HTTP isteklerini karşılar ve Service katmanına yönlendirir (Thin Controller).
    /// Yazma işlemleri [Authorize] ile JWT zorunlu; okuma (GET) açık kalabilir.
    /// Granüler çizim yetkileri GeometryService içinde kontrol edilir.
    /// </summary>
    [Route("api/[controller]")]
    [ApiController]
    public class MapController : ControllerBase
    {
        private readonly IGeometryService _geometryService;
        private readonly ISpatialAnalysisService _spatialAnalysisService;
        private readonly IAdminService _adminService;
        private readonly ILogger<MapController> _logger;

        public MapController(
            IGeometryService geometryService,
            ISpatialAnalysisService spatialAnalysisService,
            IAdminService adminService,
            ILogger<MapController> logger)
        {
            _geometryService = geometryService;
            _spatialAnalysisService = spatialAnalysisService;
            _adminService = adminService;
            _logger = logger;
        }

        /// <summary>
        /// Oturumdaki kullanıcının erişim yetkisi olan coğrafi alan sınırlarını (WKT poligonları) döner.
        /// Harita, bu sınırları hafif saydam bir katman olarak çizer ve geofence kontrolü için kullanır.
        /// </summary>
        [HttpGet("my-boundaries/{userId}")]
        public async Task<IActionResult> GetMyBoundaries(int userId)
        {
            try
            {
                var result = await _adminService.GetUserBoundariesAsync(userId);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "my-boundaries endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpPost("save")]
        [Authorize]
        public async Task<IActionResult> Save([FromBody] GeometrySaveRequest request)
        {
            try
            {
                var result = await _geometryService.SaveGeometryAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "save endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpPost("clear-session")]
        [Authorize]
        public async Task<IActionResult> ClearSession([FromBody] SessionClearRequest request)
        {
            try
            {
                var result = await _geometryService.ClearSessionAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "clear-session endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpGet("get-active-drawings/{userId}/{sessionId}")]
        public async Task<IActionResult> GetActiveDrawings(int userId, string sessionId)
        {
            try
            {
                var result = await _geometryService.GetActiveDrawingsAsync(userId, sessionId);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-active-drawings endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpGet("get-user-drawings/{userId}")]
        public async Task<IActionResult> GetUserDrawings(int userId)
        {
            try
            {
                var result = await _geometryService.GetUserDrawingsAsync(userId);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-user-drawings endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Arşiv listesini sunucu tarafında filtreleyerek döner.
        /// Opsiyonel query parametreleri: search, types, sortBy, sortDir.
        /// Örnek: /api/map/get-all-drawings/1?search=park&amp;types=Point,Line&amp;sortBy=date&amp;sortDir=desc
        /// </summary>
        [HttpGet("get-all-drawings/{userId}")]
        public async Task<IActionResult> GetAllDrawings(
            int userId,
            [FromQuery] string? search = null,
            [FromQuery] string? types = null,
            [FromQuery] string? sortBy = null,
            [FromQuery] string? sortDir = null)
        {
            try
            {
                var result = await _geometryService.GetAllDrawingsAsync(userId, search, types, sortBy, sortDir);

                if (result.IsSuccess && result.Data != null)
                    return Ok(new { drawings = result.Data.Drawings });

                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-all-drawings endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Harita tıklamasında belirli koordinat etrafındaki feature'ları GeoServer WFS üzerinden sorgular.
        /// Yoğun alanlarda WMS GetFeatureInfo yerine backend proxy + BBOX/CQL_FILTER kullanılır.
        /// </summary>
        [HttpPost("get-features-at-coordinate")]
        public async Task<IActionResult> GetFeaturesAtCoordinate([FromBody] FeaturesAtCoordinateRequest request)
        {
            try
            {
                var result = await _geometryService.GetFeaturesAtCoordinateAsync(request);
                if (!result.IsSuccess)
                {
                    return StatusCode(result.StatusCode, new { message = result.ErrorMessage });
                }

                return Ok(result.Data);
            }
            catch (GeoServerWfsException ex)
            {
                _logger.LogError(
                    ex,
                    "get-features-at-coordinate GeoServer WFS hatası. Yanıt: {GeoServerResponse}",
                    ex.GeoServerResponse?.Length > 2000 ? ex.GeoServerResponse[..2000] : ex.GeoServerResponse);
                return StatusCode(500, new { message = ex.Message, geoServerResponse = ex.GeoServerResponse });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-features-at-coordinate endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = ex.Message });
            }
        }

        /// <summary>
        /// Mekânsal sorgu builder — frontend'den gelen CQL filtresini GeoServer WFS proxy üzerinden çalıştırır.
        /// Uzun WKT / CQL için POST body kullanılır (URL uzunluk limiti aşılmaz).
        /// </summary>
        [HttpPost("get-features-by-cql")]
        public async Task<IActionResult> GetFeaturesByCql([FromBody] GetFeaturesByCqlRequest request)
        {
            try
            {
                if (request == null)
                    return BadRequest(new { message = "İstek gövdesi boş olamaz." });

                var result = await _geometryService.GetFeaturesByCqlAsync(
                    request.TypeName,
                    request.CqlFilter,
                    request.MaxFeatures > 0 ? request.MaxFeatures : 100);

                if (!result.IsSuccess)
                {
                    return StatusCode(result.StatusCode, new { message = result.ErrorMessage });
                }

                return Ok(result.Data);
            }
            catch (GeoServerWfsException ex)
            {
                _logger.LogError(
                    ex,
                    "get-features-by-cql GeoServer WFS hatası. Yanıt: {GeoServerResponse}",
                    ex.GeoServerResponse?.Length > 2000 ? ex.GeoServerResponse[..2000] : ex.GeoServerResponse);
                return StatusCode(500, new { message = ex.Message, geoServerResponse = ex.GeoServerResponse });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-features-by-cql endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = ex.Message });
            }
        }

        [HttpGet("analyze-polygon/{id}")]
        public async Task<IActionResult> AnalyzePolygon(int id, [FromQuery] int userId)
        {
            try
            {
                var result = await _spatialAnalysisService.AnalyzePolygonAsync(id, userId);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "analyze-polygon endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpGet("get-points-inside/{polygonId}")]
        public async Task<IActionResult> GetPointsInside(int polygonId, [FromQuery] int userId, [FromQuery] string? sessionId = null)
        {
            try
            {
                var result = await _spatialAnalysisService.GetPointsInsidePolygonAsync(polygonId, userId, sessionId);
                return ToInventoryActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-points-inside endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpGet("get-lines-inside/{polygonId}")]
        public async Task<IActionResult> GetLinesInside(int polygonId, [FromQuery] int userId, [FromQuery] string? sessionId = null)
        {
            try
            {
                var result = await _spatialAnalysisService.GetLinesInsidePolygonAsync(polygonId, userId, sessionId);
                return ToInventoryActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-lines-inside endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpGet("get-polygons-inside/{polygonId}")]
        public async Task<IActionResult> GetPolygonsInside(int polygonId, [FromQuery] int userId, [FromQuery] string? sessionId = null)
        {
            try
            {
                var result = await _spatialAnalysisService.GetPolygonsInsidePolygonAsync(polygonId, userId, sessionId);
                return ToInventoryActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-polygons-inside endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpPost("delete-drawing")]
        [Authorize]
        public async Task<IActionResult> DeleteDrawing([FromBody] DeleteDrawingRequest request)
        {
            try
            {
                var result = await _geometryService.DeleteDrawingAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "delete-drawing endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpPost("remove-from-session")]
        [Authorize]
        public async Task<IActionResult> RemoveFromSession([FromBody] SessionClearRequest request)
        {
            try
            {
                var result = await _geometryService.RemoveFromSessionAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "remove-from-session endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpPost("attach-to-session")]
        [Authorize]
        public async Task<IActionResult> AttachToSession([FromBody] AttachToSessionRequest request)
        {
            try
            {
                var result = await _geometryService.AttachToSessionAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "attach-to-session endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Mevcut bir çizimin isim, renk ve isteğe bağlı geometri (WKT) özniteliklerini günceller.
        /// Body'deki ModifiedUserId, değişikliği yapan aktif kullanıcıyı veritabanında auditler.
        /// Not: JWT middleware aktif olsa User.FindFirst(ClaimTypes.NameIdentifier) ile de okunabilir;
        /// mevcut mimaride frontend localStorage userId → modifiedUserId olarak gönderilir.
        /// </summary>
        [HttpPut("update-geometry/{id}")]
        [Authorize]
        public async Task<IActionResult> UpdateGeometry(int id, [FromBody] GeometryUpdateRequest request)
        {
            try
            {
                // Route'tan gelen id ile body'deki GeometryType/UserId eşleşmesi servis katmanında doğrulanır.
                // request.ModifiedUserId: sürükle-bırak veya öznitelik düzenlemesini yapan aktif kullanıcı;
                // frontend localStorage.userId → modifiedUserId olarak gönderilir (Map endpoint'leri [Authorize] değil).
                // request.WktString dolu ise Geom sütunu da güncellenir; boşsa yalnızca Name/Color değişir.
                var result = await _geometryService.UpdateGeometryAsync(id, request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "update-geometry endpoint'inde beklenmeyen hata oluştu. Id: {Id}", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Veritabanına kaydedilmemiş geçici WKT poligonu ile envanter sayımı yapar.
        /// Body: { wktString, userId } — Id gerektirmez; PostGIS ST_Intersects ile sayım döner.
        /// </summary>
        [HttpPost("analyze-temporary-wkt")]
        public async Task<IActionResult> AnalyzeTemporaryWkt([FromBody] WktAnalysisRequest request)
        {
            try
            {
                var result = await _spatialAnalysisService.AnalyzeTemporaryWktAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "analyze-temporary-wkt endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Kayıtlı geometri için detaylı kesişim analizi — isim/tür listesi döner; kaynak Id hariç tutulur.
        /// Body: { wktString, userId, excludeDrawingId, excludeGeometryType }
        /// </summary>
        [HttpPost("analyze-geometry-intersections")]
        public async Task<IActionResult> AnalyzeGeometryIntersections(
            [FromBody] GeometryIntersectionAnalysisRequest request)
        {
            try
            {
                var result = await _spatialAnalysisService.AnalyzeGeometryIntersectionsAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "analyze-geometry-intersections endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Ham WKT ile kesişen noktaları getirir. Body: { wktString, userId, sessionId? }.</summary>
        [HttpPost("get-points-by-wkt")]
        public async Task<IActionResult> GetPointsByWkt([FromBody] WktAnalysisRequest request)
        {
            try
            {
                var result = await _spatialAnalysisService.GetPointsByWktAsync(request);
                return ToInventoryActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-points-by-wkt endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Ham WKT ile kesişen çizgileri getirir. Body: { wktString, userId, sessionId? }.</summary>
        [HttpPost("get-lines-by-wkt")]
        public async Task<IActionResult> GetLinesByWkt([FromBody] WktAnalysisRequest request)
        {
            try
            {
                var result = await _spatialAnalysisService.GetLinesByWktAsync(request);
                return ToInventoryActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-lines-by-wkt endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Ham WKT ile kesişen poligonları getirir. Body: { wktString, userId, sessionId? }.</summary>
        [HttpPost("get-polygons-by-wkt")]
        public async Task<IActionResult> GetPolygonsByWkt([FromBody] WktAnalysisRequest request)
        {
            try
            {
                var result = await _spatialAnalysisService.GetPolygonsByWktAsync(request);
                return ToInventoryActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "get-polygons-by-wkt endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Service sonucunu uygun HTTP yanıtına çevirir.
        /// </summary>
        private IActionResult ToActionResult<T>(MapServiceResult<T> result)
        {
            if (result.IsSuccess)
                return StatusCode(result.StatusCode, result.Data);

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }

        /// <summary>
        /// İç envanter endpoint'leri için frontend sözleşmesi: { drawings: [...] }
        /// </summary>
        private IActionResult ToInventoryActionResult(MapServiceResult<InventoryInsidePolygonResponse> result)
        {
            if (result.IsSuccess && result.Data != null)
                return Ok(new { drawings = result.Data.Drawings });

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }
    }
}
