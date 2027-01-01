using MapApp.API.Data;
using MapApp.API.DTOs;
using MapApp.API.Models;
using MapApp.API.Models.Entities;
using MapApp.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;

namespace MapApp.API.Services
{
    /// <summary>
    /// Kullanıcı kimlik doğrulama, kayıt ve JWT token üretim iş mantığını barındıran somut servis.
    /// AuthController yalnızca HTTP isteklerini karşılar; şifre hash'leme ve token oluşturma burada yapılır.
    /// </summary>
    public class AuthService : IAuthService
    {
        // Veritabanı ve yapılandırma bağımlılıkları constructor injection ile sağlanır
        private readonly AppDbContext _context;
        private readonly IConfiguration _configuration;
        private readonly IAdminService _adminService;
        private readonly ILogger<AuthService> _logger;

        public AuthService(
            AppDbContext context,
            IConfiguration configuration,
            IAdminService adminService,
            ILogger<AuthService> logger)
        {
            _context = context;
            _configuration = configuration;
            _adminService = adminService;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<string>> RegisterAsync(UserAuthRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Username))
                return MapServiceResult<string>.Failure("Kullanıcı adı boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.Password))
                return MapServiceResult<string>.Failure("Şifre boş olamaz.", 400);

            try
            {
                // Kullanıcı adı daha önce alınmış mı kontrolü
                if (await _context.Users.AnyAsync(u => u.Username == request.Username))
                    return MapServiceResult<string>.Failure("Bu kullanıcı adı zaten alınmış.", 400);

                var user = new User
                {
                    Username = request.Username,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password)
                };

                // Yeni kullanıcıya varsayılan "Standart Kullanıcı" rolünü ata
                user.UserRoles.Add(new UserRole { RoleId = AppDbContext.DefaultUserRoleId });

                _context.Users.Add(user);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Yeni kullanıcı kaydedildi. Username: {Username}", request.Username);

                return MapServiceResult<string>.Success("Kullanıcı başarıyla oluşturuldu.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı kaydı sırasında hata. Username: {Username}", request.Username);
                return MapServiceResult<string>.Failure("Kayıt sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<AuthLoginResponse>> LoginAsync(UserAuthRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
                return MapServiceResult<AuthLoginResponse>.Failure("Kullanıcı adı ve şifre gereklidir.", 400);

            try
            {
                var user = await _context.Users
                    .Include(u => u.UserRoles)
                    .ThenInclude(ur => ur.Role)
                    .FirstOrDefaultAsync(u => u.Username == request.Username);

                if (user == null || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
                    return MapServiceResult<AuthLoginResponse>.Failure("Kullanıcı adı veya şifre hatalı.", 400);

                var token = CreateToken(user);

                _logger.LogInformation("Kullanıcı giriş yaptı. UserId: {UserId}, Username: {Username}", user.Id, user.Username);

                await _adminService.AddSystemLogAsync(new SystemLog
                {
                    ActionType = "User",
                    ActionName = "Sisteme Giriş Yaptı",
                    Username = user.Username,
                    CreatedAt = DateTime.UtcNow,
                });

                return MapServiceResult<AuthLoginResponse>.Success(new AuthLoginResponse
                {
                    Token = token,
                    UserId = user.Id,
                    Username = user.Username,
                    Preferences = UserPreferencesDto.FromUser(user),
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Giriş sırasında hata. Username: {Username}", request.Username);
                return MapServiceResult<AuthLoginResponse>.Failure("Giriş sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<string>> LogoutAsync(ClaimsPrincipal principal)
        {
            try
            {
                var username = principal.FindFirstValue(ClaimTypes.Name)
                             ?? principal.FindFirstValue(JwtRegisteredClaimNames.Sub)
                             ?? "—";

                await _adminService.AddSystemLogAsync(new SystemLog
                {
                    ActionType = "User",
                    ActionName = "Sistemden Çıkış Yaptı",
                    Username = username,
                    CreatedAt = DateTime.UtcNow,
                });

                _logger.LogInformation("Kullanıcı çıkış yaptı. Username: {Username}", username);
                return MapServiceResult<string>.Success("Çıkış kaydedildi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Çıkış logu yazılırken hata oluştu.");
                return MapServiceResult<string>.Failure("Çıkış kaydedilemedi.", 500);
            }
        }

        /// <summary>
        /// appsettings.json içindeki JWT ayarlarını kullanarak imzalı token üretir.
        /// Rol claim'leri [Authorize(Roles=...)] ile uç nokta kısıtlaması için eklenir.
        /// </summary>
        private string CreateToken(User user)
        {
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_configuration.GetSection("Jwt:Key").Value!));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha512Signature);

            var claims = new List<Claim>
            {
                new(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new(ClaimTypes.Name, user.Username)
            };

            foreach (var roleName in user.UserRoles
                         .Select(ur => ur.Role?.Name)
                         .Where(n => !string.IsNullOrWhiteSpace(n))
                         .Distinct(StringComparer.OrdinalIgnoreCase)!)
            {
                claims.Add(new Claim(ClaimTypes.Role, roleName!));
            }

            var token = new JwtSecurityToken(
                issuer: _configuration.GetSection("Jwt:Issuer").Value,
                audience: _configuration.GetSection("Jwt:Audience").Value,
                claims: claims,
                expires: DateTime.Now.AddMinutes(10),
                signingCredentials: creds
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}
