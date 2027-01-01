namespace MapApp.API.DTOs
{
    /// <summary>Admin Son İşlemler listesi için tek log kaydı DTO'su.</summary>
    public class SystemLogDto
    {
        public int Id { get; set; }
        public string ActionType { get; set; } = string.Empty;
        public string ActionName { get; set; } = string.Empty;
        public string Username { get; set; } = string.Empty;
        public string? GeometryName { get; set; }
        public string? Coordinates { get; set; }
        public string? ColorCode { get; set; }
        public DateTime CreatedAt { get; set; }
    }

    /// <summary>GET /api/admin/logs yanıt gövdesi.</summary>
    public class SystemLogsResponse
    {
        public List<SystemLogDto> Logs { get; set; } = new();
    }
}
