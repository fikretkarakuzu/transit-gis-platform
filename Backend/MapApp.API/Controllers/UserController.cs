using System.Security.Claims;
using System.Text.Json;
using MapApp.API.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MapApp.API.Controllers
{
    /// <summary>
    /// Aktif kullanıcının kişisel ayarlarını (şimdilik keybind) okuma/yazma uç noktaları.
    /// Ayarlar kullanıcı satırında jsonb olarak tutulur; cihaz değişse bile aynı ayarlar yüklenir.
    /// </summary>
    [Route("api/user")]
    [ApiController]
    [Authorize]
    public class UserController : ControllerBase
    {
        private readonly AppDbContext _context;
        private readonly ILogger<UserController> _logger;

        public UserController(AppDbContext context, ILogger<UserController> logger)
        {
            _context = context;
            _logger = logger;
        }

        /// <summary>
        /// Varsayılan keybind sözleşmesi — DB'de null varsa frontend'e fallback olarak döner.
        /// </summary>
        private static readonly Dictionary<string, string> DefaultKeybinds = new()
        {
            ["openSidebar"] = "KeyA",
            ["drawPoint"] = "KeyQ",
            ["drawLine"] = "KeyW",
            ["drawPolygon"] = "KeyE",
            ["openAnalysis"] = "KeyT",
            ["clearAnalysis"] = "Shift+KeyT",
            ["copyFeature"] = "Ctrl+KeyC",
            ["undoLastPoint"] = "Ctrl+KeyZ"
        };

        /// <summary>
        /// GET /api/user/settings
        /// Aktif kullanıcının keybind ayarlarını döner.
        /// JWT claim'inden UserId okunur; kayıt yoksa varsayılan obje döndürülür.
        /// </summary>
        [HttpGet("settings")]
        public async Task<IActionResult> GetSettings()
        {
            var userId = GetCurrentUserId();
            if (!userId.HasValue)
                return Unauthorized(new { message = "Geçersiz oturum. Kullanıcı kimliği çözülemedi." });

            var user = await _context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId.Value);
            if (user == null)
                return NotFound(new { message = "Kullanıcı bulunamadı." });

            var keybinds = ParseOrDefault(user.KeybindSettings);
            return Ok(new { keybinds });
        }

        /// <summary>
        /// PUT /api/user/settings
        /// Frontend'den gelen keybind objesini aktif kullanıcının jsonb alanına kaydeder.
        /// </summary>
        [HttpPut("settings")]
        public async Task<IActionResult> SaveSettings([FromBody] SaveUserSettingsRequest request)
        {
            if (request?.Keybinds == null || request.Keybinds.Count == 0)
                return BadRequest(new { message = "Keybind ayarları boş olamaz." });

            var userId = GetCurrentUserId();
            if (!userId.HasValue)
                return Unauthorized(new { message = "Geçersiz oturum. Kullanıcı kimliği çözülemedi." });

            var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId.Value);
            if (user == null)
                return NotFound(new { message = "Kullanıcı bulunamadı." });

            // İleriye dönük uyumluluk: gönderilen obje doğrudan JSON olarak saklanır.
            user.KeybindSettings = JsonSerializer.Serialize(request.Keybinds);
            user.ModifiedDate = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            _logger.LogInformation("Kullanıcı keybind ayarları güncellendi. UserId: {UserId}", user.Id);
            return Ok(new { message = "Ayarlar kaydedildi." });
        }

        /// <summary>
        /// JWT claim'lerinden NameIdentifier veya "sub" üzerinden kullanıcı id çözümlemesi.
        /// </summary>
        private int? GetCurrentUserId()
        {
            var raw = User.FindFirstValue(ClaimTypes.NameIdentifier)
                      ?? User.FindFirstValue("sub");

            return int.TryParse(raw, out var userId) ? userId : null;
        }

        /// <summary>
        /// DB'deki JSON bozuk/null ise güvenli şekilde varsayılan sözlüğü döndürür.
        /// </summary>
        private static Dictionary<string, string> ParseOrDefault(string? json)
        {
            if (string.IsNullOrWhiteSpace(json))
                return new Dictionary<string, string>(DefaultKeybinds);

            try
            {
                var parsed = JsonSerializer.Deserialize<Dictionary<string, string>>(json);
                if (parsed == null)
                    return new Dictionary<string, string>(DefaultKeybinds);

                // Eksik anahtarları varsayılanla tamamla; yeni sürümde backward-compatible kal.
                return DefaultKeybinds.Concat(parsed)
                    .GroupBy(kv => kv.Key)
                    .ToDictionary(g => g.Key, g => g.Last().Value);
            }
            catch
            {
                return new Dictionary<string, string>(DefaultKeybinds);
            }
        }
    }

    /// <summary>
    /// Kullanıcı ayar kaydetme payload'ı.
    /// </summary>
    public class SaveUserSettingsRequest
    {
        public Dictionary<string, string> Keybinds { get; set; } = new();
    }
}
