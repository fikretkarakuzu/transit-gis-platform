namespace MapApp.API.Routing
{
    /// <summary>Yol tarifi adımı — insan okunabilir segment.</summary>
    public class TransitStep
    {
        public string Instruction { get; set; } = string.Empty;

        public EdgeType Type { get; set; }

        public double DistanceMeters { get; set; }

        public double DurationMinutes { get; set; }

        public string StartNodeName { get; set; } = string.Empty;

        public string EndNodeName { get; set; } = string.Empty;

        public int? RouteId { get; set; }

        public GeoCoord? StartCoord { get; set; }

        public GeoCoord? EndCoord { get; set; }

        /// <summary>Transit segmentinde geçilen durak sayısı (birleştirilmiş adımlar).</summary>
        public int? StopCount { get; set; }
    }
}
