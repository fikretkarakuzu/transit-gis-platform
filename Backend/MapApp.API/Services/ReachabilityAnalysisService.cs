using System.Globalization;
using System.Text.Json;
using MapApp.API.Data;
using MapApp.API.DTOs;
using MapApp.API.Options;
using MapApp.API.Routing;
using MapApp.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NetTopologySuite.Geometries;

namespace MapApp.API.Services
{
    /// <summary>
    /// Ulaşılabilirlik — kaba PostGIS mesafe filtresi + OSRM Table (walk) / Dijkstra (transit).
    /// </summary>
    public class ReachabilityAnalysisService : IReachabilityAnalysisService
    {
        private const double EarthRadiusMeters = 6_371_000;
        private const double MetersPerMinuteWalk = 80;
        private const int BearingStepDegrees = 15;
        private const int OsrmBatchSize = 100;
        private const int MaxCandidates = 250;
        private const double DefaultGridStepMeters = 100;
        private const int MaxGridPoints = 2200;

        private readonly HttpClient _httpClient;
        private readonly AppDbContext _context;
        private readonly ITransitRoutingService _transitRoutingService;
        private readonly OsrmOptions _options;
        private readonly ILogger<ReachabilityAnalysisService> _logger;

        public ReachabilityAnalysisService(
            HttpClient httpClient,
            AppDbContext context,
            ITransitRoutingService transitRoutingService,
            IOptions<OsrmOptions> options,
            ILogger<ReachabilityAnalysisService> logger)
        {
            _httpClient = httpClient;
            _context = context;
            _transitRoutingService = transitRoutingService;
            _options = options.Value;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<double[]>>> GetReachablePointsAsync(
            double lat,
            double lon,
            int minutes,
            string mode,
            CancellationToken cancellationToken = default)
        {
            if (!IsValidLatLon(lat, lon))
                return MapServiceResult<List<double[]>>.Failure("Geçersiz lat/lon değeri.", 400);

            if (minutes < 1 || minutes > 180)
                return MapServiceResult<List<double[]>>.Failure("minutes değeri 1–180 arasında olmalıdır.", 400);

            var normalizedMode = NormalizeMode(mode);
            if (normalizedMode == null)
                return MapServiceResult<List<double[]>>.Failure(
                    "mode yalnızca 'walk' veya 'transit' olabilir.", 400);

            var radiusMeters = minutes * MetersPerMinuteWalk;
            var destinations = GenerateRingDestinations(lat, lon, radiusMeters, BearingStepDegrees);
            var allPoints = new List<(double Lat, double Lon)> { (lat, lon) };
            allPoints.AddRange(destinations);

            try
            {
                var durations = await QueryOsrmTableDurationsAsync(
                    allPoints, normalizedMode, cancellationToken);
                if (durations == null || durations.Count == 0)
                    return MapServiceResult<List<double[]>>.Failure(
                        "OSRM yanıtında durations bulunamadı.", 502);

                var maxSeconds = minutes * 60.0;
                var reachable = new List<double[]>();
                for (var i = 1; i < durations.Count && i < allPoints.Count; i++)
                {
                    var durationSeconds = durations[i];
                    if (durationSeconds == null || !double.IsFinite(durationSeconds.Value))
                        continue;
                    if (durationSeconds.Value <= maxSeconds)
                        reachable.Add(new[] { allPoints[i].Lon, allPoints[i].Lat });
                }

                return MapServiceResult<List<double[]>>.Success(reachable);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "OSRM reachable-points hesaplanırken hata.");
                return MapServiceResult<List<double[]>>.Failure(
                    "Erişilebilir noktalar hesaplanamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<ReachablePoiResponse>>> GetReachablePoisAsync(
            double lat,
            double lon,
            int minutes,
            string mode,
            CancellationToken cancellationToken = default)
        {
            if (!IsValidLatLon(lat, lon))
                return MapServiceResult<List<ReachablePoiResponse>>.Failure("Geçersiz lat/lon değeri.", 400);

            if (minutes < 1 || minutes > 180)
                return MapServiceResult<List<ReachablePoiResponse>>.Failure(
                    "minutes değeri 1–180 arasında olmalıdır.", 400);

            var normalizedMode = NormalizeMode(mode);
            if (normalizedMode == null)
                return MapServiceResult<List<ReachablePoiResponse>>.Failure(
                    "mode yalnızca 'walk' veya 'transit' olabilir.", 400);

            var maxMeters = minutes * MetersPerMinuteWalk;
            var maxSeconds = minutes * 60.0;

            try
            {
                var candidates = await LoadCandidatePointsAsync(lat, lon, maxMeters, cancellationToken);
                if (candidates.Count == 0)
                    return MapServiceResult<List<ReachablePoiResponse>>.Success(new List<ReachablePoiResponse>());

                Dictionary<string, double> durationSecondsByKey;
                if (normalizedMode == "walk")
                {
                    durationSecondsByKey = await ComputeWalkDurationsViaOsrmAsync(
                        lat, lon, candidates, cancellationToken);
                }
                else
                {
                    durationSecondsByKey = await ComputeTransitDurationsViaDijkstraAsync(
                        lat, lon, candidates);
                }

                var results = new List<ReachablePoiResponse>();
                foreach (var candidate in candidates)
                {
                    if (!durationSecondsByKey.TryGetValue(candidate.Key, out var seconds)
                        || !double.IsFinite(seconds)
                        || seconds > maxSeconds)
                    {
                        continue;
                    }

                    results.Add(new ReachablePoiResponse
                    {
                        Id = candidate.Id,
                        Name = candidate.Name,
                        Category = candidate.Category,
                        Lat = candidate.Lat,
                        Lon = candidate.Lon,
                        DurationSeconds = Math.Round(seconds, 1),
                    });
                }

                results = results
                    .OrderBy(r => r.DurationSeconds)
                    .ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
                    .ToList();

                return MapServiceResult<List<ReachablePoiResponse>>.Success(results);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "reachable-pois hesaplanırken hata.");
                return MapServiceResult<List<ReachablePoiResponse>>.Failure(
                    "Ulaşılabilir POI'ler hesaplanamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<ReachabilitySurfacePoint>>> GetReachabilitySurfaceAsync(
            double lat,
            double lon,
            int minutes,
            string mode,
            CancellationToken cancellationToken = default)
        {
            if (!IsValidLatLon(lat, lon))
                return MapServiceResult<List<ReachabilitySurfacePoint>>.Failure("Geçersiz lat/lon değeri.", 400);

            if (minutes < 1 || minutes > 180)
                return MapServiceResult<List<ReachabilitySurfacePoint>>.Failure(
                    "minutes değeri 1–180 arasında olmalıdır.", 400);

            var normalizedMode = NormalizeMode(mode);
            if (normalizedMode == null)
                return MapServiceResult<List<ReachabilitySurfacePoint>>.Failure(
                    "mode yalnızca 'walk' veya 'transit' olabilir.", 400);

            var radiusMeters = minutes * MetersPerMinuteWalk;
            var maxSeconds = minutes * 60.0;
            var grid = GenerateSpatialGrid(lat, lon, radiusMeters, DefaultGridStepMeters);

            if (grid.Count == 0)
                return MapServiceResult<List<ReachabilitySurfacePoint>>.Success(new List<ReachabilitySurfacePoint>());

            try
            {
                var surface = new List<ReachabilitySurfacePoint>();

                // Merkez noktayı her zaman ekle (sıcak çekirdek)
                surface.Add(new ReachabilitySurfacePoint
                {
                    Lat = lat,
                    Lon = lon,
                    DurationSeconds = 0,
                });

                for (var offset = 0; offset < grid.Count; offset += OsrmBatchSize)
                {
                    cancellationToken.ThrowIfCancellationRequested();
                    var batch = grid.Skip(offset).Take(OsrmBatchSize).ToList();
                    var points = new List<(double Lat, double Lon)> { (lat, lon) };
                    points.AddRange(batch);

                    var durations = await QueryOsrmTableDurationsAsync(
                        points, normalizedMode, cancellationToken);
                    if (durations == null) continue;

                    for (var i = 0; i < batch.Count; i++)
                    {
                        var durationIndex = i + 1;
                        if (durationIndex >= durations.Count) break;
                        var seconds = durations[durationIndex];
                        if (seconds == null || !double.IsFinite(seconds.Value)) continue;
                        if (seconds.Value > maxSeconds) continue;

                        surface.Add(new ReachabilitySurfacePoint
                        {
                            Lat = Math.Round(batch[i].Lat, 6),
                            Lon = Math.Round(batch[i].Lon, 6),
                            DurationSeconds = Math.Round(seconds.Value, 1),
                        });
                    }
                }

                _logger.LogInformation(
                    "Reachability surface: grid={Grid}, reachable={Reachable}, minutes={Minutes}, mode={Mode}",
                    grid.Count,
                    surface.Count,
                    minutes,
                    normalizedMode);

                return MapServiceResult<List<ReachabilitySurfacePoint>>.Success(surface);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "reachability-surface hesaplanırken hata.");
                return MapServiceResult<List<ReachabilitySurfacePoint>>.Failure(
                    "Ulaşılabilirlik yüzeyi hesaplanamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<ReachablePoiListItem>>> GetReachablePoisListAsync(
            double lat,
            double lon,
            int minutes,
            CancellationToken cancellationToken = default)
        {
            if (!IsValidLatLon(lat, lon))
                return MapServiceResult<List<ReachablePoiListItem>>.Failure("Geçersiz lat/lon değeri.", 400);

            if (minutes < 1 || minutes > 180)
                return MapServiceResult<List<ReachablePoiListItem>>.Failure(
                    "minutes değeri 1–180 arasında olmalıdır.", 400);

            var maxMeters = minutes * MetersPerMinuteWalk;
            var maxSeconds = minutes * 60.0;

            try
            {
                var candidates = await LoadPoiOnlyCandidatesAsync(lat, lon, maxMeters, cancellationToken);
                if (candidates.Count == 0)
                    return MapServiceResult<List<ReachablePoiListItem>>.Success(new List<ReachablePoiListItem>());

                var durationSecondsByKey = await ComputeWalkDurationsViaOsrmAsync(
                    lat, lon, candidates, cancellationToken);

                var results = new List<ReachablePoiListItem>();
                foreach (var candidate in candidates)
                {
                    if (!durationSecondsByKey.TryGetValue(candidate.Key, out var seconds)
                        || !double.IsFinite(seconds)
                        || seconds > maxSeconds)
                    {
                        continue;
                    }

                    results.Add(new ReachablePoiListItem
                    {
                        Id = candidate.Id,
                        Name = candidate.Name,
                        Category = candidate.Category,
                        DurationSeconds = Math.Round(seconds, 1),
                    });
                }

                results = results
                    .OrderBy(r => r.DurationSeconds)
                    .ThenBy(r => r.Name, StringComparer.OrdinalIgnoreCase)
                    .ToList();

                return MapServiceResult<List<ReachablePoiListItem>>.Success(results);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "reachable-pois-list hesaplanırken hata.");
                return MapServiceResult<List<ReachablePoiListItem>>.Failure(
                    "Ulaşılabilir POI listesi hesaplanamadı.", 500);
            }
        }

        /// <summary>
        /// Merkez etrafında bbox ızgarası; daire dışı noktalar elenir. Yoğunluk limiti aşılırsa adım büyütülür.
        /// </summary>
        private static List<(double Lat, double Lon)> GenerateSpatialGrid(
            double centerLat,
            double centerLon,
            double radiusMeters,
            double preferredStepMeters)
        {
            var step = preferredStepMeters;
            // Tahmini nokta sayısı ≈ (2R/step)^2 * π/4
            while (step < radiusMeters)
            {
                var approxCount = Math.PI * Math.Pow(radiusMeters / step, 2);
                if (approxCount <= MaxGridPoints) break;
                step += 25;
            }

            var latStep = step / 111_320.0;
            var cosLat = Math.Max(0.01, Math.Cos(DegreesToRadians(centerLat)));
            var lonStep = step / (111_320.0 * cosLat);
            var latDelta = radiusMeters / 111_320.0;
            var lonDelta = radiusMeters / (111_320.0 * cosLat);

            var minLat = centerLat - latDelta;
            var maxLat = centerLat + latDelta;
            var minLon = centerLon - lonDelta;
            var maxLon = centerLon + lonDelta;

            var points = new List<(double Lat, double Lon)>();
            for (var gridLat = minLat; gridLat <= maxLat + (latStep * 0.5); gridLat += latStep)
            {
                for (var gridLon = minLon; gridLon <= maxLon + (lonStep * 0.5); gridLon += lonStep)
                {
                    if (!IsValidLatLon(gridLat, gridLon)) continue;
                    // Merkez noktayı yüzey metodunda ayrıca ekliyoruz
                    if (Math.Abs(gridLat - centerLat) < 1e-9 && Math.Abs(gridLon - centerLon) < 1e-9)
                        continue;
                    if (HaversineMeters(centerLat, centerLon, gridLat, gridLon) > radiusMeters)
                        continue;
                    points.Add((gridLat, gridLon));
                }
            }

            return points;
        }

        private async Task<List<CandidatePoint>> LoadPoiOnlyCandidatesAsync(
            double lat,
            double lon,
            double maxMeters,
            CancellationToken cancellationToken)
        {
            var degreeTolerance = maxMeters / 111_320.0;
            var center = new Point(lon, lat) { SRID = 4326 };

            var poisRaw = await _context.Pois
                .AsNoTracking()
                .Include(p => p.Category)
                .Where(p => p.Geom != null && p.Geom.IsWithinDistance(center, degreeTolerance))
                .Take(MaxCandidates)
                .ToListAsync(cancellationToken);

            var list = new List<CandidatePoint>();
            foreach (var poi in poisRaw)
            {
                var coord = poi.Geom?.Coordinate;
                if (coord == null) continue;
                var poiLat = coord.Y;
                var poiLon = coord.X;
                if (!IsValidLatLon(poiLat, poiLon)) continue;
                if (HaversineMeters(lat, lon, poiLat, poiLon) > maxMeters) continue;

                list.Add(new CandidatePoint
                {
                    Key = $"poi:{poi.Id}",
                    Id = poi.Id,
                    Name = string.IsNullOrWhiteSpace(poi.Name) ? $"POI {poi.Id}" : poi.Name.Trim(),
                    Category = string.IsNullOrWhiteSpace(poi.Category?.Name)
                        ? "POI"
                        : poi.Category!.Name.Trim(),
                    Lat = poiLat,
                    Lon = poiLon,
                });
            }

            return list
                .OrderBy(c => HaversineMeters(lat, lon, c.Lat, c.Lon))
                .Take(MaxCandidates)
                .ToList();
        }

        private async Task<List<CandidatePoint>> LoadCandidatePointsAsync(
            double lat,
            double lon,
            double maxMeters,
            CancellationToken cancellationToken)
        {
            // geometry(Point,4326) → ST_DWithin derece biriminde; kaba daire filtresi
            var degreeTolerance = maxMeters / 111_320.0;
            var center = new Point(lon, lat) { SRID = 4326 };

            var poisRaw = await _context.Pois
                .AsNoTracking()
                .Include(p => p.Category)
                .Where(p => p.Geom != null && p.Geom.IsWithinDistance(center, degreeTolerance))
                .Take(MaxCandidates)
                .ToListAsync(cancellationToken);

            var stationsRaw = await _context.TransportStations
                .AsNoTracking()
                .Where(s => s.Geom != null && s.Geom.IsWithinDistance(center, degreeTolerance))
                .Take(MaxCandidates)
                .ToListAsync(cancellationToken);

            var list = new List<CandidatePoint>();

            foreach (var poi in poisRaw)
            {
                var coord = poi.Geom?.Coordinate;
                if (coord == null) continue;
                var poiLat = coord.Y;
                var poiLon = coord.X;
                if (!IsValidLatLon(poiLat, poiLon)) continue;
                var air = HaversineMeters(lat, lon, poiLat, poiLon);
                if (air > maxMeters) continue;

                list.Add(new CandidatePoint
                {
                    Key = $"poi:{poi.Id}",
                    Id = poi.Id,
                    Name = string.IsNullOrWhiteSpace(poi.Name) ? $"POI {poi.Id}" : poi.Name.Trim(),
                    Category = string.IsNullOrWhiteSpace(poi.Category?.Name)
                        ? "POI"
                        : poi.Category!.Name.Trim(),
                    Lat = poiLat,
                    Lon = poiLon,
                });
            }

            foreach (var station in stationsRaw)
            {
                if (station.Geom == null) continue;
                var stationLat = station.Geom.Y;
                var stationLon = station.Geom.X;
                if (!IsValidLatLon(stationLat, stationLon)) continue;
                var air = HaversineMeters(lat, lon, stationLat, stationLon);
                if (air > maxMeters) continue;

                list.Add(new CandidatePoint
                {
                    Key = $"station:{station.Id}",
                    Id = station.Id,
                    Name = string.IsNullOrWhiteSpace(station.Name)
                        ? $"Durak {station.Id}"
                        : station.Name.Trim(),
                    Category = "Durak",
                    Lat = stationLat,
                    Lon = stationLon,
                });
            }

            return list
                .OrderBy(c => HaversineMeters(lat, lon, c.Lat, c.Lon))
                .Take(MaxCandidates)
                .ToList();
        }

        private async Task<Dictionary<string, double>> ComputeWalkDurationsViaOsrmAsync(
            double lat,
            double lon,
            List<CandidatePoint> candidates,
            CancellationToken cancellationToken)
        {
            var result = new Dictionary<string, double>(StringComparer.Ordinal);

            for (var offset = 0; offset < candidates.Count; offset += OsrmBatchSize)
            {
                var batch = candidates.Skip(offset).Take(OsrmBatchSize).ToList();
                var points = new List<(double Lat, double Lon)> { (lat, lon) };
                points.AddRange(batch.Select(c => (c.Lat, c.Lon)));

                var durations = await QueryOsrmTableDurationsAsync(points, "walk", cancellationToken);
                if (durations == null) continue;

                for (var i = 0; i < batch.Count; i++)
                {
                    var durationIndex = i + 1;
                    if (durationIndex >= durations.Count) break;
                    var seconds = durations[durationIndex];
                    if (seconds == null || !double.IsFinite(seconds.Value)) continue;
                    result[batch[i].Key] = seconds.Value;
                }
            }

            return result;
        }

        private async Task<Dictionary<string, double>> ComputeTransitDurationsViaDijkstraAsync(
            double lat,
            double lon,
            List<CandidatePoint> candidates)
        {
            var destinations = candidates
                .Select(c => (c.Key, new GeoCoord { Lat = c.Lat, Lon = c.Lon }))
                .ToList();

            var minutesByKey = await _transitRoutingService.GetTravelTimesFromOriginAsync(
                new GeoCoord { Lat = lat, Lon = lon },
                destinations);

            var result = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (var (key, minutes) in minutesByKey)
            {
                if (!double.IsFinite(minutes)) continue;
                result[key] = minutes * 60.0;
            }

            return result;
        }

        /// <summary>
        /// OSRM /table — sources=0; dönüş: her hedef için saniye (index 0 = merkez).
        /// </summary>
        private async Task<List<double?>?> QueryOsrmTableDurationsAsync(
            IReadOnlyList<(double Lat, double Lon)> points,
            string mode,
            CancellationToken cancellationToken)
        {
            if (points.Count < 2) return null;

            var coordPath = string.Join(";", points.Select(p =>
                $"{p.Lon.ToString(CultureInfo.InvariantCulture)},{p.Lat.ToString(CultureInfo.InvariantCulture)}"));

            var baseUrl = mode == "transit"
                ? _options.DrivingTableBaseUrl.TrimEnd('/')
                : _options.FootTableBaseUrl.TrimEnd('/');

            var requestUrl = $"{baseUrl}/{coordPath}?sources=0";

            using var response = await _httpClient.GetAsync(requestUrl, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "OSRM table isteği başarısız. Status={Status} Body={Body}",
                    (int)response.StatusCode,
                    body.Length > 500 ? body[..500] : body);
                return null;
            }

            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("durations", out var durationsEl)
                || durationsEl.GetArrayLength() == 0)
            {
                return null;
            }

            var sourceRow = durationsEl[0];
            var list = new List<double?>(sourceRow.GetArrayLength());
            foreach (var cell in sourceRow.EnumerateArray())
            {
                if (cell.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                {
                    list.Add(null);
                    continue;
                }

                if (cell.TryGetDouble(out var value) && double.IsFinite(value))
                    list.Add(value);
                else
                    list.Add(null);
            }

            return list;
        }

        private static List<(double Lat, double Lon)> GenerateRingDestinations(
            double lat,
            double lon,
            double radiusMeters,
            int bearingStepDegrees)
        {
            var result = new List<(double Lat, double Lon)>();
            for (var bearing = 0; bearing < 360; bearing += bearingStepDegrees)
                result.Add(DestinationPoint(lat, lon, radiusMeters, bearing));
            return result;
        }

        private static (double Lat, double Lon) DestinationPoint(
            double latDeg,
            double lonDeg,
            double distanceMeters,
            double bearingDeg)
        {
            var lat1 = DegreesToRadians(latDeg);
            var lon1 = DegreesToRadians(lonDeg);
            var bearing = DegreesToRadians(bearingDeg);
            var angularDistance = distanceMeters / EarthRadiusMeters;

            var lat2 = Math.Asin(
                Math.Sin(lat1) * Math.Cos(angularDistance)
                + Math.Cos(lat1) * Math.Sin(angularDistance) * Math.Cos(bearing));

            var lon2 = lon1 + Math.Atan2(
                Math.Sin(bearing) * Math.Sin(angularDistance) * Math.Cos(lat1),
                Math.Cos(angularDistance) - Math.Sin(lat1) * Math.Sin(lat2));

            return (RadiansToDegrees(lat2), NormalizeLongitude(RadiansToDegrees(lon2)));
        }

        private static double HaversineMeters(double lat1, double lon1, double lat2, double lon2)
        {
            var dLat = DegreesToRadians(lat2 - lat1);
            var dLon = DegreesToRadians(lon2 - lon1);
            var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2)
                + Math.Cos(DegreesToRadians(lat1)) * Math.Cos(DegreesToRadians(lat2))
                  * Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
            return 2 * EarthRadiusMeters * Math.Asin(Math.Min(1, Math.Sqrt(a)));
        }

        private static string? NormalizeMode(string? mode)
        {
            var normalized = (mode ?? "walk").Trim().ToLowerInvariant();
            return normalized is "walk" or "transit" ? normalized : null;
        }

        private static bool IsValidLatLon(double lat, double lon) =>
            double.IsFinite(lat)
            && double.IsFinite(lon)
            && lat is >= -90 and <= 90
            && lon is >= -180 and <= 180;

        private static double DegreesToRadians(double degrees) => degrees * Math.PI / 180.0;

        private static double RadiansToDegrees(double radians) => radians * 180.0 / Math.PI;

        private static double NormalizeLongitude(double lon)
        {
            while (lon > 180) lon -= 360;
            while (lon < -180) lon += 360;
            return lon;
        }

        private sealed class CandidatePoint
        {
            public string Key { get; set; } = string.Empty;
            public int Id { get; set; }
            public string Name { get; set; } = string.Empty;
            public string Category { get; set; } = string.Empty;
            public double Lat { get; set; }
            public double Lon { get; set; }
        }
    }
}
