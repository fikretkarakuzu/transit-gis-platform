using MapApp.API.Data;
using MapApp.API.DTOs;
using MapApp.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;

namespace MapApp.API.Services
{
    /// <summary>
    /// Viewport BBOX'ına göre kapsanan duraklar ve 400 m dışındaki kör nokta POI'ler.
    /// Mesafe: geometry(4326) üzerinde ~derece toleransı (400 / 111320 ≈ 0.0036°).
    /// </summary>
    public class CoverageBlindSpotService : ICoverageBlindSpotService
    {
        /// <summary>~400 metre → derece (ekvator yaklaşık).</summary>
        private const double BlindSpotDegreeTolerance = 400.0 / 111320.0;

        private readonly AppDbContext _context;
        private readonly ILogger<CoverageBlindSpotService> _logger;
        private readonly GeometryFactory _geometryFactory = new(new PrecisionModel(), 4326);

        public CoverageBlindSpotService(
            AppDbContext context,
            ILogger<CoverageBlindSpotService> logger)
        {
            _context = context;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<CoverageBlindSpotResponse>> GetCoverageBlindSpotsAsync(
            double minLon,
            double minLat,
            double maxLon,
            double maxLat,
            CancellationToken cancellationToken = default)
        {
            if (minLon >= maxLon || minLat >= maxLat)
            {
                return MapServiceResult<CoverageBlindSpotResponse>.Failure(
                    "Geçersiz BBOX: min değerler max değerlerden küçük olmalıdır.", 400);
            }

            if (minLon < -180 || maxLon > 180 || minLat < -90 || maxLat > 90)
            {
                return MapServiceResult<CoverageBlindSpotResponse>.Failure(
                    "BBOX EPSG:4326 sınırları dışında.", 400);
            }

            var bbox = CreateBboxPolygon(minLon, minLat, maxLon, maxLat);

            try
            {
                var coveredStops = await _context.TransportStations
                    .AsNoTracking()
                    .Where(s => s.Geom != null && bbox.Intersects(s.Geom))
                    .Select(s => new CoverageStopPointDto
                    {
                        Lat = s.Geom!.Y,
                        Lon = s.Geom.X,
                    })
                    .ToListAsync(cancellationToken);

                var blindPoiEntities = await _context.Pois
                    .AsNoTracking()
                    .Include(p => p.Category)
                    .Where(p => p.Geom != null && bbox.Intersects(p.Geom))
                    .Where(p => !_context.TransportStations.Any(d =>
                        d.Geom != null &&
                        d.Geom.IsWithinDistance(p.Geom, BlindSpotDegreeTolerance)))
                    .ToListAsync(cancellationToken);

                var blindSpots = blindPoiEntities
                    .Select(p =>
                    {
                        var point = p.Geom as Point ?? p.Geom.Centroid;
                        return new CoverageBlindSpotDto
                        {
                            Lat = point.Y,
                            Lon = point.X,
                            Name = p.Name,
                            Type = p.Category?.Name ?? string.Empty,
                        };
                    })
                    .ToList();

                _logger.LogInformation(
                    "Coverage-blindspots: BBOX=[{MinLon},{MinLat},{MaxLon},{MaxLat}] stops={StopCount} blindSpots={BlindCount}",
                    minLon, minLat, maxLon, maxLat, coveredStops.Count, blindSpots.Count);

                return MapServiceResult<CoverageBlindSpotResponse>.Success(new CoverageBlindSpotResponse
                {
                    CoveredStops = coveredStops,
                    BlindSpots = blindSpots,
                });
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Coverage-blindspots sorgu hatası.");
                return MapServiceResult<CoverageBlindSpotResponse>.Failure(
                    "Kapsam analizi sırasında bir hata oluştu.", 500);
            }
        }

        private Polygon CreateBboxPolygon(double minLon, double minLat, double maxLon, double maxLat)
        {
            var ring = _geometryFactory.CreateLinearRing(new[]
            {
                new Coordinate(minLon, minLat),
                new Coordinate(maxLon, minLat),
                new Coordinate(maxLon, maxLat),
                new Coordinate(minLon, maxLat),
                new Coordinate(minLon, minLat),
            });

            var polygon = _geometryFactory.CreatePolygon(ring);
            polygon.SRID = 4326;
            return polygon;
        }
    }
}
