namespace MapApp.API.Options
{
    /// <summary>
    /// GeoServer WFS/WMS bağlantı ayarları — appsettings.json "GeoServer" bölümünden okunur.
    /// </summary>
    public class GeoServerOptions
    {
        public const string SectionName = "GeoServer";

        /// <summary>GeoServer OWS uç noktası (WFS GetFeature istekleri buraya gider).</summary>
        public string OwsUrl { get; set; } = "http://localhost:8080/geoserver/transit_gis/ows";

        /// <summary>Workspace öneki (ör. transit_gis).</summary>
        public string Workspace { get; set; } = "transit_gis";

        public string PointLayer { get; set; } = "point_datas";
        public string LineLayer { get; set; } = "line_datas";
        public string PolygonLayer { get; set; } = "polygon_datas";

        /// <summary>POI katmanı (GeoServer SQL View / pub: poi_datas).</summary>
        public string PoiLayer { get; set; } = "poi_datas";

        /// <summary>Ulaşım güzergah WMS/WFS görünümü (eski manuel çizgi; artık kullanılmıyor).</summary>
        [Obsolete("Manuel güzergah geometrisi kaldırıldı; duraklar + OSRM kullanılır.")]
        public string TransportRouteLayer { get; set; } = "v_transport_routes";

        /// <summary>Ulaşım durak WMS/WFS görünümü.</summary>
        public string TransportStationLayer { get; set; } = "v_transport_stations";

        /// <summary>OSRM rota WMS/WFS görünümü.</summary>
        public string TransportOsrmRouteLayer { get; set; } = "v_transport_osrm_routes";

        /// <summary>Harita tıklamasında BBOX toleransı (EPSG:4326 derece cinsinden).</summary>
        public double ClickToleranceDegrees { get; set; } = 0.00015;

        /// <summary>WFS tıklama sorgusunda döndürülecek maksimum feature sayısı.</summary>
        public int MaxFeaturesPerClick { get; set; } = 50;

        public string GetTypeName(string layerName) => $"{Workspace}:{layerName}";
    }
}
