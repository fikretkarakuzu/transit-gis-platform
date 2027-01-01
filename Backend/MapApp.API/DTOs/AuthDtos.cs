namespace MapApp.API.DTOs
{
    /// <summary>
    /// Kayıt ve giriş endpoint'lerinden gelen kullanıcı kimlik bilgilerini taşır.
    /// </summary>
    public class UserAuthRequest
    {
        public string Username { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
    }

    /// <summary>
    /// Başarılı giriş sonrası frontend'e dönen JWT ve kullanıcı özet bilgisi.
    /// </summary>
    public class AuthLoginResponse
    {
        public string Token { get; set; } = string.Empty;
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public UserPreferencesDto Preferences { get; set; } = new();
    }
}
