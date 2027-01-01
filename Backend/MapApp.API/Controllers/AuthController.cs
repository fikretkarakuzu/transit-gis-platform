using MapApp.API.DTOs;
using MapApp.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace MapApp.API.Controllers
{
    /// <summary>
    /// Kimlik doğrulama API uç noktaları.
    /// Kayıt ve giriş iş mantığı IAuthService'e delegasyon yapılır (Thin Controller).
    /// </summary>
    [Route("api/[controller]")]
    [ApiController]
    public class AuthController : ControllerBase
    {
        private readonly IAuthService _authService;

        public AuthController(IAuthService authService)
        {
            _authService = authService;
        }

        [HttpPost("register")]
        public async Task<IActionResult> Register(UserAuthRequest request)
        {
            var result = await _authService.RegisterAsync(request);

            if (result.IsSuccess)
                return Ok(result.Data);

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login(UserAuthRequest request)
        {
            var result = await _authService.LoginAsync(request);

            if (result.IsSuccess && result.Data != null)
                return Ok(new
                {
                    token = result.Data.Token,
                    userId = result.Data.UserId,
                    username = result.Data.Username
                });

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }

        /// <summary>Oturum kapatma — çıkış logu yazılır (istemci finally bloğunda token'ı siler).</summary>
        [HttpPost("logout")]
        [Authorize]
        public async Task<IActionResult> Logout()
        {
            var result = await _authService.LogoutAsync(User);

            if (result.IsSuccess)
                return Ok(new { message = result.Data });

            return StatusCode(result.StatusCode, result.ErrorMessage);
        }
    }
}
