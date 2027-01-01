namespace MapApp.API.DTOs
{
    /// <summary>CQL filtreli WFS GetFeature proxy isteği (POST body).</summary>
    public class GetFeaturesByCqlRequest
    {
        /// <summary>GeoServer typeName — örn. transit_gis:poi_datas</summary>
        public string TypeName { get; set; } = string.Empty;

        /// <summary>ECQL / CQL filtresi (ham metin; proxy URL-encode eder).</summary>
        public string CqlFilter { get; set; } = string.Empty;

        /// <summary>Maksimum feature sayısı (1–500).</summary>
        public int MaxFeatures { get; set; } = 100;
    }
}
