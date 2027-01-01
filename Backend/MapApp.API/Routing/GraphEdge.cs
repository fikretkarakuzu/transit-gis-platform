namespace MapApp.API.Routing
{
    /// <summary>Yönlü graf kenarı — maliyet (dakika) + mesafe.</summary>
    public class GraphEdge
    {
        public string TargetNodeId { get; set; } = string.Empty;

        /// <summary>Süre maliyeti (dakika) — Dijkstra Weight.</summary>
        public double Weight { get; set; }

        public double DistanceMeters { get; set; }

        public EdgeType Type { get; set; }

        /// <summary>Otobüs kenarıysa güzergah kimliği.</summary>
        public int? RouteId { get; set; }
    }
}
