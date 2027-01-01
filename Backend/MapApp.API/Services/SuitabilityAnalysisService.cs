using MapApp.API.Data;
using MapApp.API.DTOs;
using MapApp.API.Models;
using MapApp.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace MapApp.API.Services
{
    /// <summary>
    /// Suitability Analysis — hedef poligon içindeki kriter kategorilerindeki POI'leri
    /// kullanıcı ağırlıklarıyla döner (ısı haritası kaynağı).
    /// </summary>
    public class SuitabilityAnalysisService : ISuitabilityAnalysisService
    {
        private readonly AppDbContext _context;
        private readonly ILogger<SuitabilityAnalysisService> _logger;
        private readonly WKTReader _wktReader = new();

        public SuitabilityAnalysisService(
            AppDbContext context,
            ILogger<SuitabilityAnalysisService> logger)
        {
            _context = context;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<SuitabilityPoiResponse>>> RunSuitabilityAnalysisAsync(
            SuitabilityAnalysisRequest request)
        {
            if (request == null)
                return MapServiceResult<List<SuitabilityPoiResponse>>.Failure("İstek gövdesi boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.PolygonWkt))
                return MapServiceResult<List<SuitabilityPoiResponse>>.Failure("PolygonWkt boş olamaz.", 400);

            if (request.Criteria == null || request.Criteria.Count == 0)
                return MapServiceResult<List<SuitabilityPoiResponse>>.Failure(
                    "En az bir analiz kriteri gönderilmelidir.", 400);

            // Aynı CategoryId birden fazla gelirse son ağırlık kazanır
            var weightByCategory = new Dictionary<int, double>();
            foreach (var criterion in request.Criteria)
            {
                if (criterion.CategoryId <= 0)
                    return MapServiceResult<List<SuitabilityPoiResponse>>.Failure(
                        "Geçersiz CategoryId.", 400);

                if (criterion.Weight < 0 || criterion.Weight > 100)
                    return MapServiceResult<List<SuitabilityPoiResponse>>.Failure(
                        "Weight değeri 0–100 arasında olmalıdır.", 400);

                weightByCategory[criterion.CategoryId] = criterion.Weight;
            }

            Geometry userPolygon;
            try
            {
                userPolygon = _wktReader.Read(request.PolygonWkt.Trim());
                // Frontend EPSG:4326 WKT gönderir (LocationAnalysisModal / Map draw)
                userPolygon.SRID = 4326;
            }
            catch (ParseException ex)
            {
                _logger.LogWarning(ex, "Suitability analizi WKT parse hatası.");
                return MapServiceResult<List<SuitabilityPoiResponse>>.Failure("Geçersiz WKT formatı.", 400);
            }

            if (userPolygon.IsEmpty)
                return MapServiceResult<List<SuitabilityPoiResponse>>.Failure("Poligon geometrisi boş olamaz.", 400);

            var categoryIds = weightByCategory.Keys.ToList();

            try
            {
                // Soft-delete global filter zaten IsDeleted=false uygular.
                // Üst kategori seçildiğinde alt kategori POI'leri de dahil:
                // CategoryId eşleşmesi VEYA Category.ParentId eşleşmesi.
                var pois = await _context.Pois
                    .AsNoTracking()
                    .Include(p => p.Category)
                    .Where(p =>
                        p.IsActive
                        && p.Geom != null
                        && (
                            categoryIds.Contains(p.CategoryId)
                            || (p.Category != null
                                && p.Category.ParentId != null
                                && categoryIds.Contains(p.Category.ParentId.Value)))
                        && userPolygon.Intersects(p.Geom))
                    .ToListAsync();

                var results = pois
                    .Select(p =>
                    {
                        var point = p.Geom as Point ?? p.Geom.Centroid;
                        // Doğrudan kategori ağırlığı öncelikli; yoksa üst kategori (ParentId) ağırlığı
                        var weight = ResolveCriterionWeight(p, weightByCategory);

                        return new SuitabilityPoiResponse
                        {
                            Id = p.Id,
                            Name = p.Name,
                            CategoryName = p.Category?.Name ?? string.Empty,
                            X = point.X,
                            Y = point.Y,
                            Weight = weight,
                        };
                    })
                    // Üst + alt kategori aynı anda seçilmişse mükerrer POI kayıtlarını tekilleştir
                    .GroupBy(p => p.Id)
                    .Select(g => g.First())
                    .ToList();

                return MapServiceResult<List<SuitabilityPoiResponse>>.Success(results);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Suitability analizi sırasında hata oluştu.");
                return MapServiceResult<List<SuitabilityPoiResponse>>.Failure(
                    "Suitability analizi çalıştırılamadı.", 500);
            }
        }

        /// <summary>
        /// POI için kriter ağırlığını çözer: önce kendi CategoryId, sonra Category.ParentId.
        /// </summary>
        private static double ResolveCriterionWeight(
            Poi poi,
            IReadOnlyDictionary<int, double> weightByCategory)
        {
            if (weightByCategory.TryGetValue(poi.CategoryId, out var directWeight))
                return directWeight;

            if (poi.Category?.ParentId is int parentId
                && weightByCategory.TryGetValue(parentId, out var parentWeight))
                return parentWeight;

            return 0;
        }
    }
}
