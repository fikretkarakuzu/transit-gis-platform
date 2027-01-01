using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>GeoServer WFS GeoJSON yanıtını frontend'e proxy olarak iletmek için sarmalayıcı.</summary>
    public class WfsGeoJsonResponse
    {
        [JsonPropertyName("type")]
        public string Type { get; set; } = "FeatureCollection";

        [JsonPropertyName("features")]
        public List<WfsGeoJsonFeature> Features { get; set; } = new();
    }

    public class WfsGeoJsonFeature
    {
        [JsonPropertyName("type")]
        public string Type { get; set; } = "Feature";

        [JsonPropertyName("id")]
        public string? Id { get; set; }

        [JsonPropertyName("geometry")]
        public object? Geometry { get; set; }

        [JsonPropertyName("properties")]
        public Dictionary<string, object?> Properties { get; set; } = new();
    }
}
