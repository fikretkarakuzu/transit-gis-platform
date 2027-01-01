namespace MapApp.API.DTOs
{
    /// <summary>Ağaç yapısında POI kategori düğümü.</summary>
    public class PoiCategoryTreeDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public int? ParentId { get; set; }
        public bool IsActive { get; set; }
        public DateTime CreatedAt { get; set; }
        public List<PoiCategoryTreeDto> Children { get; set; } = new();
    }

    /// <summary>Düz liste / seçim için kategori özeti.</summary>
    public class PoiCategoryDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public int? ParentId { get; set; }
        public bool IsActive { get; set; }
        public DateTime CreatedAt { get; set; }
    }

    /// <summary>Yeni kategori oluşturma isteği.</summary>
    public class CreatePoiCategoryRequest
    {
        public string Name { get; set; } = string.Empty;
        public int? ParentId { get; set; }
    }

    /// <summary>Kategori güncelleme isteği.</summary>
    public class UpdatePoiCategoryRequest
    {
        public string Name { get; set; } = string.Empty;
        public int? ParentId { get; set; }
        public bool? IsActive { get; set; }
    }

    /// <summary>POI liste / detay yanıtı.</summary>
    public class PoiDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public int CategoryId { get; set; }
        public string CategoryName { get; set; } = string.Empty;

        /// <summary>Örn: "Yeme-İçme > Restoran".</summary>
        public string CategoryPath { get; set; } = string.Empty;

        /// <summary>7 günlük mesai JSON'u (Pazartesi…Pazar).</summary>
        public string WorkingHours { get; set; } = string.Empty;
        public string Wkt { get; set; } = string.Empty;
        public int UserId { get; set; }
        public string Username { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public bool IsActive { get; set; }
    }

    /// <summary>Yeni POI oluşturma isteği — WKT Point (EPSG:4326).</summary>
    public class CreatePoiRequest
    {
        public string Name { get; set; } = string.Empty;
        public int CategoryId { get; set; }

        /// <summary>7 günlük mesai JSON'u (Pazartesi…Pazar).</summary>
        public string WorkingHours { get; set; } = string.Empty;
        public string Wkt { get; set; } = string.Empty;
        public int UserId { get; set; }
    }

    /// <summary>POI güncelleme isteği.</summary>
    public class UpdatePoiRequest
    {
        public string Name { get; set; } = string.Empty;
        public int CategoryId { get; set; }

        /// <summary>7 günlük mesai JSON'u (Pazartesi…Pazar).</summary>
        public string WorkingHours { get; set; } = string.Empty;

        /// <summary>Doluysa konum da güncellenir.</summary>
        public string? Wkt { get; set; }

        public int UserId { get; set; }
    }

    /// <summary>
    /// Arama çubuğu için hafif POI sonucu — Id, ad, kategori ve haritada zoom için koordinatlar.
    /// </summary>
    public class PoiSearchResultDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string CategoryName { get; set; } = string.Empty;

        /// <summary>EPSG:4326 boylam (X).</summary>
        public double X { get; set; }

        /// <summary>EPSG:4326 enlem (Y).</summary>
        public double Y { get; set; }

        /// <summary>Opsiyonel WKT Point — istemci tercihine göre kullanılabilir.</summary>
        public string Wkt { get; set; } = string.Empty;
    }
}
