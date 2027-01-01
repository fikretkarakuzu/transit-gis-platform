namespace MapApp.API.DTOs
{
    /// <summary>
    /// Konum Analizi (Suitability Analysis) isteği — hedef poligon + ağırlıklı POI kriterleri.
    /// </summary>
    public class SuitabilityAnalysisRequest
    {
        /// <summary>Hedef bölge WKT geometrisi (EPSG:4326).</summary>
        public string PolygonWkt { get; set; } = string.Empty;

        /// <summary>Kategori bazlı ağırlık (puan) listesi.</summary>
        public List<AnalysisCriterion> Criteria { get; set; } = new();
    }

    /// <summary>Tek bir analiz kriteri — POI kategorisi ve 0–100 arası ağırlık.</summary>
    public class AnalysisCriterion
    {
        public int CategoryId { get; set; }

        /// <summary>Kullanıcının verdiği puan / ağırlık (0–100).</summary>
        public double Weight { get; set; }
    }

    /// <summary>
    /// Suitability analizi sonucu — poligon içindeki eşleşen POI + kategori ağırlığı.
    /// </summary>
    public class SuitabilityPoiResponse
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string CategoryName { get; set; } = string.Empty;

        /// <summary>Boylam (EPSG:4326).</summary>
        public double X { get; set; }

        /// <summary>Enlem (EPSG:4326).</summary>
        public double Y { get; set; }

        /// <summary>Kategori için kullanıcının belirlediği ağırlık (0–100).</summary>
        public double Weight { get; set; }
    }

    /// <summary>Ulaşılabilirlik analizi — gerçek seyahat süreli POI / durak.</summary>
    public class ReachablePoiResponse
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty;
        public double Lat { get; set; }
        public double Lon { get; set; }
        public double DurationSeconds { get; set; }
    }

    /// <summary>Ulaşılabilirlik yüzeyi — ısı haritası ızgara noktası (POI değil).</summary>
    public class ReachabilitySurfacePoint
    {
        public double Lat { get; set; }
        public double Lon { get; set; }

        /// <summary>Merkeze minimum toplam seyahat süresi (saniye).</summary>
        public double TotalDurationSeconds { get; set; }

        /// <summary>Geriye uyumluluk — TotalDurationSeconds ile aynı.</summary>
        public double DurationSeconds { get; set; }
    }

    /// <summary>Panel listesi için POI (haritaya çizilmez).</summary>
    public class ReachablePoiListItem
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty;
        public double DurationSeconds { get; set; }
    }

    /// <summary>Durak kapsamı / kör nokta analizi yanıtı.</summary>
    public class CoverageBlindSpotResponse
    {
        public List<CoverageStopPointDto> CoveredStops { get; set; } = new();
        public List<CoverageBlindSpotDto> BlindSpots { get; set; } = new();
    }

    /// <summary>BBOX içindeki otobüs durağı (heatmap noktası).</summary>
    public class CoverageStopPointDto
    {
        public double Lat { get; set; }
        public double Lon { get; set; }
    }

    /// <summary>Hiçbir durağa 400 m'den yakın olmayan POI (kör nokta).</summary>
    public class CoverageBlindSpotDto
    {
        public double Lat { get; set; }
        public double Lon { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Type { get; set; } = string.Empty;
    }
}
