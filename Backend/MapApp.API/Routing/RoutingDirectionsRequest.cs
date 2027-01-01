namespace MapApp.API.Routing
{
    /// <summary>Çok noktalı yol tarifi isteği (A → ara noktalar → B).</summary>
    public class RoutingDirectionsRequest
    {
        public List<GeoCoord> Points { get; set; } = new();
    }
}
