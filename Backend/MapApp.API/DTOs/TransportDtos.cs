namespace MapApp.API.DTOs
{
    /// <summary>
    /// Güzergah + durakları tek istekte kaydetme (sepet / bulk create).
    /// </summary>
    public class RouteBulkCreateRequest
    {
        public string Name { get; set; } = string.Empty;

        /// <summary>HEX renk kodu (ör. #3388ff).</summary>
        public string Color { get; set; } = "#3388ff";

        /// <summary>
        /// Güzergah LineString WKT (EPSG:4326). Boş bırakılırsa duraklardan türetilir;
        /// fiziksel rota OSRM ile ayrıca kaydedilir.
        /// </summary>
        public string? RouteWkt { get; set; }

        public List<StationBulkItem> Stations { get; set; } = new();
    }

    /// <summary>Toplu kayıt içindeki tek durak kalemi.</summary>
    public class StationBulkItem
    {
        public string Name { get; set; } = string.Empty;

        /// <summary>Durak Point WKT (EPSG:4326).</summary>
        public string StationWkt { get; set; } = string.Empty;

        /// <summary>Güzergah üzerindeki sıra.</summary>
        public int OrderIndex { get; set; }
    }

    /// <summary>Güzergah yanıtı — bağlı duraklar OrderIndex'e göre sıralı.</summary>
    public class RouteResponse
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Color { get; set; } = string.Empty;
        public string RouteWkt { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public bool IsActive { get; set; }
        public List<StationResponse> Stations { get; set; } = new();
    }

    /// <summary>Durak yanıtı — WKT + lon/lat (X/Y).</summary>
    public class StationResponse
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public int TransportRouteId { get; set; }
        public int OrderIndex { get; set; }
        public string StationWkt { get; set; } = string.Empty;

        /// <summary>Boylam (EPSG:4326).</summary>
        public double X { get; set; }

        /// <summary>Enlem (EPSG:4326).</summary>
        public double Y { get; set; }
    }

    /// <summary>Mevcut güzergaha tekil durak ekleme isteği.</summary>
    public class StationCreateRequest
    {
        public int RouteId { get; set; }
        public string Name { get; set; } = string.Empty;

        /// <summary>Durak Point WKT (EPSG:4326).</summary>
        public string StationWkt { get; set; } = string.Empty;

        /// <summary>
        /// İstenen sıra. Null ise sona eklenir.
        /// Verilirse mevcut duraklar kaydırılarak bu indekse yerleştirilir.
        /// </summary>
        public int? OrderIndex { get; set; }
    }

    /// <summary>Güzergah durak sırası güncelleme — ID listesi yeni sırayı temsil eder.</summary>
    public class RouteReorderRequest
    {
        public List<int> StationIds { get; set; } = new();
    }

    /// <summary>
    /// Güzergah + durakları tek transaction ile güncelleme (admin modal / pop-up kaydet).
    /// </summary>
    public class RouteFullUpdateRequest
    {
        public string Name { get; set; } = string.Empty;
        public string Color { get; set; } = "#3388ff";
        public List<StationUpdateItem> Stations { get; set; } = new();
    }

    /// <summary>
    /// Güncelleme kalemi — Id yoksa yeni durak; IsDeleted=true ise soft-delete.
    /// </summary>
    public class StationUpdateItem
    {
        public int? Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? StationWkt { get; set; }
        public int OrderIndex { get; set; }
        public bool IsDeleted { get; set; }
    }

    /// <summary>
    /// OSRM rota geometrisini güzergaha kaydetme — RouteWkt veya GeoJSON Geometry.
    /// </summary>
    public class UpdateOsrmRouteRequest
    {
        /// <summary>LineString WKT (EPSG:4326).</summary>
        public string? RouteWkt { get; set; }

        /// <summary>
        /// GeoJSON geometry objesi (ör. { "type": "LineString", "coordinates": [...] }).
        /// RouteWkt boşsa kullanılır.
        /// </summary>
        public System.Text.Json.JsonElement? Geometry { get; set; }
    }
}
