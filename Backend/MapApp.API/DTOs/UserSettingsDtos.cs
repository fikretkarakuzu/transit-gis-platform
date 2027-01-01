namespace MapApp.API.DTOs
{
    /// <summary>Kullanıcının harita çizim ve kısayol tercihleri.</summary>
    public class UserPreferencesDto
    {
        public string DefaultDrawColor { get; set; } = "#3388ff";
        public bool IsContinuousDrawing { get; set; }
        public bool UseCrosshairCursor { get; set; }
        public string HeatmapShortcut { get; set; } = "h";
        public bool IsClusteringEnabled { get; set; }
        public bool ShowMeasurements { get; set; } = true;

        public static UserPreferencesDto FromUser(Models.User user) => new()
        {
            DefaultDrawColor = string.IsNullOrWhiteSpace(user.DefaultDrawColor) ? "#3388ff" : user.DefaultDrawColor,
            IsContinuousDrawing = user.IsContinuousDrawing,
            UseCrosshairCursor = user.UseCrosshairCursor,
            HeatmapShortcut = string.IsNullOrWhiteSpace(user.HeatmapShortcut) ? "h" : user.HeatmapShortcut.ToLowerInvariant(),
            IsClusteringEnabled = user.IsClusteringEnabled,
            ShowMeasurements = user.ShowMeasurements,
        };
    }

    /// <summary>PUT /api/users/settings istek gövdesi.</summary>
    public class UpdateUserSettingsRequest
    {
        public string? DefaultDrawColor { get; set; }
        public bool? IsContinuousDrawing { get; set; }
        public bool? UseCrosshairCursor { get; set; }
        public string? HeatmapShortcut { get; set; }
        public bool? IsClusteringEnabled { get; set; }
        public bool? ShowMeasurements { get; set; }
    }

    /// <summary>PUT /api/users/credentials istek gövdesi.</summary>
    public class UpdateUserCredentialsRequest
    {
        public string? Username { get; set; }
        public string? Password { get; set; }
    }

    /// <summary>GET /api/users/me yanıtı.</summary>
    public class UserProfileResponse
    {
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public UserPreferencesDto Preferences { get; set; } = new();
    }
}
