using System.Security.Claims;
using MapApp.API.Data;
using MapApp.API.DTOs;
using MapApp.API.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MapApp.API.Controllers
{
    /// <summary>
    /// Kullanıcı profil, çizim tercihleri ve kimlik bilgisi güncelleme uç noktaları.
    /// </summary>
    [Route("api/users")]
    [ApiController]
    [Authorize]
    public class UsersController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly ILogger<UsersController> _logger;

        public UsersController(AppDbContext context, ILogger<UsersController> logger)
        {
            _context = context;
            _logger = logger;
        }

        /// <summary>Aktif kullanıcının profil ve çizim tercihlerini döner.</summary>
        [HttpGet("me")]
        public async Task<IActionResult> GetMe()
        {
            var user = await GetCurrentUserAsync();
            if (user == null)
                return Unauthorized(new { message = "Geçersiz oturum." });

            return Ok(ToProfileResponse(user));
        }

        /// <summary>Çizim ve ısı haritası kısayol tercihlerini günceller.</summary>
        [HttpPut("settings")]
        public async Task<IActionResult> UpdateSettings([FromBody] UpdateUserSettingsRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "İstek gövdesi boş olamaz." });

            var user = await GetCurrentUserAsync(trackChanges: true);
            if (user == null)
                return Unauthorized(new { message = "Geçersiz oturum." });

            if (!string.IsNullOrWhiteSpace(request.DefaultDrawColor))
            {
                var color = request.DefaultDrawColor.Trim();
                if (!color.StartsWith('#') || color.Length < 4)
                    return BadRequest(new { message = "Geçersiz renk kodu." });
                user.DefaultDrawColor = color;
            }

            if (request.IsContinuousDrawing.HasValue)
                user.IsContinuousDrawing = request.IsContinuousDrawing.Value;

            if (request.UseCrosshairCursor.HasValue)
                user.UseCrosshairCursor = request.UseCrosshairCursor.Value;

            if (request.IsClusteringEnabled.HasValue)
                user.IsClusteringEnabled = request.IsClusteringEnabled.Value;

            if (request.ShowMeasurements.HasValue)
                user.ShowMeasurements = request.ShowMeasurements.Value;

            if (!string.IsNullOrWhiteSpace(request.HeatmapShortcut))
            {
                var shortcut = request.HeatmapShortcut.Trim().ToLowerInvariant();
                if (shortcut.Length != 1 || !char.IsLetterOrDigit(shortcut[0]))
                    return BadRequest(new { message = "Isı haritası kısayolu tek bir harf veya rakam olmalıdır." });
                user.HeatmapShortcut = shortcut;
            }

            user.ModifiedDate = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            _logger.LogInformation("Kullanıcı çizim ayarları güncellendi. UserId: {UserId}", user.Id);
            return Ok(new { message = "Ayarlar kaydedildi.", preferences = UserPreferencesDto.FromUser(user) });
        }

        /// <summary>Kullanıcı adı ve/veya parolayı günceller.</summary>
        [HttpPut("credentials")]
        public async Task<IActionResult> UpdateCredentials([FromBody] UpdateUserCredentialsRequest request)
        {
            if (request == null)
                return BadRequest(new { message = "İstek gövdesi boş olamaz." });

            var hasUsername = !string.IsNullOrWhiteSpace(request.Username);
            var hasPassword = !string.IsNullOrWhiteSpace(request.Password);
            if (!hasUsername && !hasPassword)
                return BadRequest(new { message = "Yeni kullanıcı adı veya parola gönderilmelidir." });

            var user = await GetCurrentUserAsync(trackChanges: true);
            if (user == null)
                return Unauthorized(new { message = "Geçersiz oturum." });

            if (hasUsername)
            {
                var nextUsername = request.Username!.Trim();
                if (nextUsername.Length < 2)
                    return BadRequest(new { message = "Kullanıcı adı en az 2 karakter olmalıdır." });

                var taken = await _context.Users
                    .AnyAsync(u => u.Id != user.Id && u.Username == nextUsername);
                if (taken)
                    return BadRequest(new { message = "Bu kullanıcı adı zaten kullanılıyor." });

                user.Username = nextUsername;
            }

            if (hasPassword)
            {
                if (request.Password!.Length < 4)
                    return BadRequest(new { message = "Parola en az 4 karakter olmalıdır." });

                user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password);
            }

            user.ModifiedDate = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            _logger.LogInformation("Kullanıcı kimlik bilgileri güncellendi. UserId: {UserId}", user.Id);
            return Ok(new
            {
                message = "Bilgileriniz güncellendi.",
                username = user.Username,
            });
        }

        private async Task<User?> GetCurrentUserAsync(bool trackChanges = false)
        {
            var userId = GetCurrentUserId();
            if (!userId.HasValue)
                return null;

            var query = trackChanges
                ? _context.Users.AsQueryable()
                : _context.Users.AsNoTracking();

            return await query.FirstOrDefaultAsync(u => u.Id == userId.Value);
        }

        private int? GetCurrentUserId()
        {
            var raw = User.FindFirstValue(ClaimTypes.NameIdentifier)
                      ?? User.FindFirstValue("sub");
            return int.TryParse(raw, out var userId) ? userId : null;
        }

        private static UserProfileResponse ToProfileResponse(User user) => new()
        {
            UserId = user.Id,
            Username = user.Username,
            Preferences = UserPreferencesDto.FromUser(user),
        };
    }
}
