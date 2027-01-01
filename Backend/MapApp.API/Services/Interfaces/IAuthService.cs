using MapApp.API.DTOs;
using System.Security.Claims;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>
    /// Kullanıcı kimlik doğrulama, kayıt ve JWT token yönetimini yöneten servis sözleşmesi.
    /// Controller katmanı doğrudan veritabanına erişmez; tüm auth iş mantığı burada toplanır.
    /// </summary>
    public interface IAuthService
    {
        /// <summary>Yeni kullanıcı kaydı oluşturur; şifreyi BCrypt ile hash'ler.</summary>
        Task<MapServiceResult<string>> RegisterAsync(UserAuthRequest request);

        /// <summary>Kullanıcı adı/şifre doğrulaması yapar ve JWT token üretir.</summary>
        Task<MapServiceResult<AuthLoginResponse>> LoginAsync(UserAuthRequest request);

        /// <summary>Çıkış logu yazar; istemci token'ı finally bloğunda temizler.</summary>
        Task<MapServiceResult<string>> LogoutAsync(ClaimsPrincipal user);
    }
}
