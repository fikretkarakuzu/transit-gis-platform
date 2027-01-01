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
    /// Admin paneli API uçları — kullanıcı/rol/yetki yönetimi ve sistem metrikleri.
    /// Tüm uçlar yönetici rolü ister; yalnızca permission-system-names ve role-names
    /// oturum açmış her kullanıcıya kendi kaydı için açıktır (istemci girişte kullanır).
    /// </summary>
    [Route("api/admin")]
    [ApiController]
    [Authorize]
    public class AdminController : ControllerBase
    {
        private readonly IAdminService _adminService;
        private readonly ILogger<AdminController> _logger;

        public AdminController(IAdminService adminService, ILogger<AdminController> logger)
        {
            _adminService = adminService;
            _logger = logger;
        }

        /// <summary>Dashboard istatistik kartları: kullanıcı, rol ve çizim sayıları.</summary>
        [HttpGet("metrics")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetMetrics()
        {
            try
            {
                var result = await _adminService.GetMetricsAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /metrics endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Kullanıcıları rolleri ve aktiflik durumlarıyla listeler (sayfalama destekli).</summary>
        [HttpGet("users")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetUsers([FromQuery] int page = 1, [FromQuery] int pageSize = 10)
        {
            try
            {
                // pageSize gönderilmediyse veya 0 ise tüm liste (geriye dönük uyumluluk)
                if (pageSize <= 0)
                {
                    var allResult = await _adminService.GetUsersAsync();
                    return ToActionResult(allResult);
                }

                var result = await _adminService.GetUsersPagedAsync(page, pageSize);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /users endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Yeni kullanıcı oluşturur ve seçilen rolü atar.</summary>
        [HttpPost("users")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> CreateUser([FromBody] CreateUserRequest request)
        {
            try
            {
                var result = await _adminService.CreateUserAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /users endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Kullanıcının IsActive durumunu tersine çevirir (Aktif ↔ Pasif).</summary>
        [HttpPut("users/{id}/toggle-status")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> ToggleUserStatus(int id)
        {
            try
            {
                var result = await _adminService.ToggleUserStatusAsync(id);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "PUT /users/{UserId}/toggle-status endpoint'inde hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Kullanıcıyı yumuşak siler (IsDeleted=true).</summary>
        [HttpDelete("users/{id}")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> DeleteUser(int id)
        {
            try
            {
                var result = await _adminService.SoftDeleteUserAsync(id);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DELETE /users/{UserId} endpoint'inde hata.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpGet("roles")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetRoles()
        {
            try
            {
                var result = await _adminService.GetRolesAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /roles endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Yeni rol oluşturur; seçilen yetkiler RolePermissions tablosuna yazılır.</summary>
        [HttpPost("roles")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> CreateRole([FromBody] UpsertRoleRequest request)
        {
            try
            {
                var result = await _adminService.CreateRoleAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /roles endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Rol günceller. Id=1 (Sistem Yöneticisi) için ad değiştirilemez ve mevcut yetkiler kaldırılamaz.
        /// </summary>
        [HttpPut("roles/{id}")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> UpdateRole(int id, [FromBody] UpsertRoleRequest request)
        {
            try
            {
                var result = await _adminService.UpdateRoleAsync(id, request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "PUT /roles/{RoleId} endpoint'inde beklenmeyen hata oluştu.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Rol siler. Id=1 ve Id=2 sistem rolleri olduğu için silinemez; ilişkili kayıtlar cascade ile temizlenir.
        /// </summary>
        [HttpDelete("roles/{id}")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> DeleteRole(int id)
        {
            try
            {
                var result = await _adminService.DeleteRoleAsync(id);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DELETE /roles/{RoleId} endpoint'inde beklenmeyen hata oluştu.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>
        /// Veritabanındaki tüm aktif yetkileri listeler.
        /// Admin panelindeki rol ve kullanıcı yetki matrisi bu uç noktadan beslenir.
        /// </summary>
        [HttpGet("permissions")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetPermissions()
        {
            try
            {
                var result = await _adminService.GetPermissionsAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /permissions endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpGet("users/{userId}/permissions-matrix")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetUserPermissionsMatrix(int userId)
        {
            try
            {
                var result = await _adminService.GetUserPermissionsMatrixAsync(userId);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /users/{UserId}/permissions-matrix endpoint'inde beklenmeyen hata oluştu.", userId);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Aktif kullanıcının sahip olduğu yetki sistem adlarını döner (harita butonları için).</summary>
        [HttpGet("users/{userId}/permission-system-names")]
        public async Task<IActionResult> GetUserPermissionSystemNames(int userId)
        {
            if (!CanReadUser(userId))
                return Forbid();

            try
            {
                var result = await _adminService.GetUserPermissionSystemNamesAsync(userId);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /users/{UserId}/permission-system-names endpoint'inde hata.", userId);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Kullanıcının atanmış rol adlarını döner (cbsoperator FAB vb. için).</summary>
        [HttpGet("users/{userId}/role-names")]
        public async Task<IActionResult> GetUserRoleNames(int userId)
        {
            if (!CanReadUser(userId))
                return Forbid();

            try
            {
                var result = await _adminService.GetUserRoleNamesAsync(userId);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /users/{UserId}/role-names endpoint'inde hata.", userId);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpPost("users/{userId}/assign-roles")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> AssignRoles(int userId, [FromBody] AssignRolesRequest request)
        {
            // Super Admin kilidi AdminService.AssignRolesAsync içinde uygulanır:
            // UserId=1 için "Sistem Yöneticisi" rolü listeden çıkarılırsa 400 döner.
            try
            {
                var result = await _adminService.AssignRolesAsync(userId, request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /users/{UserId}/assign-roles endpoint'inde beklenmeyen hata oluştu.", userId);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        [HttpPost("users/{userId}/assign-permissions")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> AssignPermissions(int userId, [FromBody] AssignPermissionsRequest request)
        {
            // Özel yetki ataması — rol mirasından bağımsız doğrudan UserPermissions tablosunu günceller.
            // Super Admin rol kilidi assign-roles uçunda; özel yetkiler rol üzerinden de gelir.
            try
            {
                var result = await _adminService.AssignPermissionsAsync(userId, request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /users/{UserId}/assign-permissions endpoint'inde beklenmeyen hata oluştu.", userId);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        // --- Coğrafi çalışma alanları (Alan Yetkileri) ---

        /// <summary>Kayıtlı coğrafi çalışma alanlarını (poligon sınırları) listeler.</summary>
        [HttpGet("spatial-permissions")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetSpatialPermissions()
        {
            try
            {
                var result = await _adminService.GetSpatialPermissionsAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /spatial-permissions endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>WKT formatında gelen yeni bir çalışma alanı poligonunu ve adını kaydeder.</summary>
        [HttpPost("spatial-permissions")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> CreateSpatialPermission([FromBody] CreateSpatialPermissionRequest request)
        {
            try
            {
                var result = await _adminService.CreateSpatialPermissionAsync(request);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POST /spatial-permissions endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Belirtilen coğrafi çalışma alanını yumuşak siler.</summary>
        [HttpDelete("spatial-permissions/{id}")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> DeleteSpatialPermission(int id)
        {
            try
            {
                var result = await _adminService.DeleteSpatialPermissionAsync(id);
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "DELETE /spatial-permissions/{Id} endpoint'inde beklenmeyen hata oluştu.", id);
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Admin Son İşlemler ekranı — sistem loglarını en yeni kayıt üstte olacak şekilde döner.</summary>
        [HttpGet("logs")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetLogs()
        {
            try
            {
                var result = await _adminService.GetSystemLogsAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /logs endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Tüm geometri tablolarından birleşik çizim listesi (soft-delete dahil).</summary>
        [HttpGet("all-drawings")]
        [Authorize(Roles = RbacConstants.AdminRoles)]
        public async Task<IActionResult> GetAllDrawings()
        {
            try
            {
                var result = await _adminService.GetAllDrawingsAsync();
                return ToActionResult(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "GET /all-drawings endpoint'inde beklenmeyen hata oluştu.");
                return StatusCode(500, new { message = "Sunucuda beklenmedik bir hata oluştu", error = ex.Message });
            }
        }

        /// <summary>Kullanıcı yalnızca kendi kaydını okuyabilir; yöneticiler tüm kayıtları okuyabilir.</summary>
        private bool CanReadUser(int userId)
        {
            var raw = User.FindFirstValue(ClaimTypes.NameIdentifier)
                      ?? User.FindFirstValue("sub");

            return (int.TryParse(raw, out var currentUserId) && currentUserId == userId)
                   || RbacConstants.AdminRoles.Split(',').Any(User.IsInRole);
        }

        private IActionResult ToActionResult<T>(MapServiceResult<T> result)
        {
            if (result.IsSuccess)
                return StatusCode(result.StatusCode, result.Data);

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }
    }
}
