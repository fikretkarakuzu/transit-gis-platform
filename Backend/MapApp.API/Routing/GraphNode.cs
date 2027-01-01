namespace MapApp.API.Routing
{
    /// <summary>Toplu taşıma graf düğümü — durak veya sanal Start/End.</summary>
    public class GraphNode
    {
        /// <summary>Düğüm kimliği — örn. "s:42", "Start", "End".</summary>
        public string Id { get; set; } = string.Empty;

        public double Lat { get; set; }

        public double Lon { get; set; }

        /// <summary>Bağlı güzergah kimliği (durak düğümlerinde).</summary>
        public int? RouteId { get; set; }

        /// <summary>TransportStation kimliği (durak düğümlerinde).</summary>
        public int? StationId { get; set; }

        public string Name { get; set; } = string.Empty;
    }
}
