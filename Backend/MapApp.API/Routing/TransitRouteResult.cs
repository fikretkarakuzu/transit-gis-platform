namespace MapApp.API.Routing
{
    /// <summary>A→B çok modlu yol tarifi sonucu.</summary>
    public class TransitRouteResult
    {
        public double TotalDurationMinutes { get; set; }

        public double TotalDistanceMeters { get; set; }

        public List<TransitStep> Steps { get; set; } = new();

        /// <summary>Rota bulunamadıysa açıklama.</summary>
        public string? Message { get; set; }
    }
}
