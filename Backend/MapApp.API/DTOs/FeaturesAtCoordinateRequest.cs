using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// Harita tıklamasında belirli bir BBOX içindeki feature'ları WFS üzerinden sorgulamak için istek gövdesi.
    /// </summary>
    public class FeaturesAtCoordinateRequest
    {
        /// <summary>JWT'den atanır; istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }

        /// <summary>BBOX minimum X (EPSG:3857, metre).</summary>
        public double MinX { get; set; }

        /// <summary>BBOX minimum Y (EPSG:3857, metre).</summary>
        public double MinY { get; set; }

        /// <summary>BBOX maksimum X (EPSG:3857, metre).</summary>
        public double MaxX { get; set; }

        /// <summary>BBOX maksimum Y (EPSG:3857, metre).</summary>
        public double MaxY { get; set; }
    }
}
