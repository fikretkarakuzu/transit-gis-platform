using System.Globalization;
using System.Text.Json;
using MapApp.API.Data;
using MapApp.API.DTOs;
using MapApp.API.Models;
using MapApp.API.Options;
using MapApp.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NetTopologySuite.Geometries;

namespace MapApp.API.Services
{
    /// <summary>
    /// 3 aşamalı multimodal flood fill:
    /// 1) Merkez → tüm hedefler (OSRM foot)
    /// 2) Ulaşılan duraklardan hat boyunca otobüs (simülasyon ortalama hızı, bekleme=0)
    /// 3) Otobüsle varılan duraklardan grid'e terminal yürüme (OSRM foot)
    /// </summary>
    public class MultiModalReachabilityService : IMultiModalReachabilityService
    {
        private const double EarthRadiusMeters = 6_371_000;
        private const double MetersPerMinuteWalk = 80;
        private const double GridStepMeters = 100;
        private const int MaxGridPoints = 2200;
        private const int OsrmBatchSize = 100;

        /// <summary>Simülasyon ortalama hızı (28 km/h) — durak arası ETA.</summary>
        private const double BusAverageSpeedMs = 28.0 / 3.6;

        /// <summary>Yol mesafesi yaklaşımı (Haversine × tortuosity).</summary>
        private const double RoadTortuosity = 1.3;

        private readonly HttpClient _httpClient;
        private readonly AppDbContext _context;
        private readonly OsrmOptions _options;
        private readonly ILogger<MultiModalReachabilityService> _logger;

        public MultiModalReachabilityService(
            HttpClient httpClient,
            AppDbContext context,
            IOptions<OsrmOptions> options,
            ILogger<MultiModalReachabilityService> logger)
        {
            _httpClient = httpClient;
            _context = context;
            _options = options.Value;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<ReachabilitySurfacePoint>>> CalculateSurfaceAsync(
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

            try
            {
                var grid = GenerateSpatialGrid(lat, lon, radiusMeters, GridStepMeters);
                var stations = await LoadStationsInRadiusAsync(lat, lon, radiusMeters, cancellationToken);

                // Hedefler = grid + duraklar
                var targets = new List<TargetPoint>(grid.Count + stations.Count);
                for (var i = 0; i < grid.Count; i++)
                {
                    targets.Add(new TargetPoint
                    {
                        Key = $"g:{i}",
                        Kind = TargetKind.Grid,
                        GridIndex = i,
                        Lat = grid[i].Lat,
                        Lon = grid[i].Lon,
                    });
                }

                foreach (var station in stations)
                {
                    targets.Add(new TargetPoint
                    {
                        Key = $"s:{station.Id}",
                        Kind = TargetKind.Station,
                        StationId = station.Id,
                        Lat = station.Lat,
                        Lon = station.Lon,
                    });
                }

                var bestTime = targets.ToDictionary(
                    t => t.Key,
                    _ => double.PositiveInfinity,
                    StringComparer.Ordinal);

                // ── Dalga 1: Base Walk ──────────────────────────────────────
                var snappedOrigin = await ApplyOsrmFootFromOriginAsync(
                    lat, lon, targets, bestTime, maxSeconds, cancellationToken);

                var transitUpdatedStations = new HashSet<string>(StringComparer.Ordinal);

                // ── Dalga 2: Transit Hop ────────────────────────────────────
                if (normalizedMode == "transit" && stations.Count > 0)
                {
                    var routes = await LoadRoutesWithStationsAsync(cancellationToken);
                    PropagateTransitHops(stations, routes, bestTime, maxSeconds, transitUpdatedStations);
                }

                // ── Dalga 3: Terminal Walk ──────────────────────────────────
                if (normalizedMode == "transit" && transitUpdatedStations.Count > 0)
                {
                    var stationByKey = targets
                        .Where(t => t.Kind == TargetKind.Station)
                        .ToDictionary(t => t.Key, t => t, StringComparer.Ordinal);

                    var gridTargets = targets.Where(t => t.Kind == TargetKind.Grid).ToList();

                    foreach (var stationKey in transitUpdatedStations)
                    {
                        cancellationToken.ThrowIfCancellationRequested();
                        if (!bestTime.TryGetValue(stationKey, out var arrival)
                            || !double.IsFinite(arrival)
                            || arrival >= maxSeconds)
                        {
                            continue;
                        }

                        if (!stationByKey.TryGetValue(stationKey, out var stationTarget))
                            continue;

                        var remaining = maxSeconds - arrival;
                        var walkRadius = remaining / 60.0 * MetersPerMinuteWalk;
                        var nearbyGrids = gridTargets
                            .Where(g => HaversineMeters(
                                stationTarget.Lat, stationTarget.Lon, g.Lat, g.Lon) <= walkRadius)
                            .ToList();

                        if (nearbyGrids.Count == 0) continue;

                        await ApplyOsrmFootFromStationToGridsAsync(
                            stationTarget.Lat,
                            stationTarget.Lon,
                            arrival,
                            nearbyGrids,
                            bestTime,
                            maxSeconds,
                            cancellationToken);
                    }
                }

                var surface = new List<ReachabilitySurfacePoint>();
                var targetByKey = targets.ToDictionary(t => t.Key, StringComparer.Ordinal);

                for (var i = 0; i < grid.Count; i++)
                {
                    var key = $"g:{i}";
                    if (!bestTime.TryGetValue(key, out var seconds)
                        || !double.IsFinite(seconds)
                        || seconds > maxSeconds)
                    {
                        continue;
                    }

                    // Heatmap'e kör ızgara değil; OSRM'nin sokağa yapıştırdığı (snapped) koordinat
                    double outLat = grid[i].Lat;
                    double outLon = grid[i].Lon;
                    if (targetByKey.TryGetValue(key, out var target)
                        && target.SnappedLat.HasValue
                        && target.SnappedLon.HasValue)
                    {
                        outLat = target.SnappedLat.Value;
                        outLon = target.SnappedLon.Value;
                    }

                    surface.Add(new ReachabilitySurfacePoint
                    {
                        Lat = Math.Round(outLat, 6),
                        Lon = Math.Round(outLon, 6),
                        TotalDurationSeconds = Math.Round(seconds, 1),
                        DurationSeconds = Math.Round(seconds, 1),
                    });
                }

                // Merkez — OSRM snap varsa onu kullan (yola yapışık sıcak çekirdek)
                double centerOutLat = snappedOrigin?.Lat ?? lat;
                double centerOutLon = snappedOrigin?.Lon ?? lon;
                if (!surface.Any(p =>
                        Math.Abs(p.Lat - centerOutLat) < 1e-5 && Math.Abs(p.Lon - centerOutLon) < 1e-5))
                {
                    surface.Insert(0, new ReachabilitySurfacePoint
                    {
                        Lat = Math.Round(centerOutLat, 6),
                        Lon = Math.Round(centerOutLon, 6),
                        TotalDurationSeconds = 0,
                        DurationSeconds = 0,
                    });
                }

                _logger.LogInformation(
                    "Flood-fill surface: grid={Grid}, stations={Stations}, reachable={Reachable}, mode={Mode}, minutes={Minutes}",
                    grid.Count,
                    stations.Count,
                    surface.Count,
                    normalizedMode,
                    minutes);

                return MapServiceResult<List<ReachabilitySurfacePoint>>.Success(surface);
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "MultiModal reachability surface hesaplanırken hata.");
                return MapServiceResult<List<ReachabilitySurfacePoint>>.Failure(
                    "Ulaşılabilirlik yüzeyi hesaplanamadı.", 500);
            }
        }

        /// <summary>Dalga 1 — merkezden tüm hedeflere OSRM foot table (+ snapped koordinat).</summary>
        /// <returns>Kaynağın (merkez) OSRM snap koordinatı.</returns>
        private async Task<(double Lat, double Lon)?> ApplyOsrmFootFromOriginAsync(
            double originLat,
            double originLon,
            List<TargetPoint> targets,
            Dictionary<string, double> bestTime,
            double maxSeconds,
            CancellationToken cancellationToken)
        {
            (double Lat, double Lon)? snappedOrigin = null;

            for (var offset = 0; offset < targets.Count; offset += OsrmBatchSize)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var batch = targets.Skip(offset).Take(OsrmBatchSize).ToList();
                var points = new List<(double Lat, double Lon)> { (originLat, originLon) };
                points.AddRange(batch.Select(t => (t.Lat, t.Lon)));

                var table = await QueryOsrmFootTableAsync(points, cancellationToken);
                if (table == null) continue;

                if (snappedOrigin == null
                    && table.Snapped.Count > 0
                    && table.Snapped[0] is { } originSnap)
                {
                    snappedOrigin = (originSnap.Lat, originSnap.Lon);
                }

                for (var i = 0; i < batch.Count; i++)
                {
                    var idx = i + 1;
                    if (idx >= table.Durations.Count) break;
                    var seconds = table.Durations[idx];
                    if (seconds == null || !double.IsFinite(seconds.Value) || seconds.Value > maxSeconds)
                        continue;

                    var target = batch[i];
                    var key = target.Key;
                    if (seconds.Value < bestTime[key])
                        bestTime[key] = seconds.Value;

                    // destinations[idx].location = OSRM'nin sokağa yapıştırdığı gerçek nokta
                    if (idx < table.Snapped.Count && table.Snapped[idx] is { } snap)
                    {
                        target.SnappedLon = snap.Lon;
                        target.SnappedLat = snap.Lat;
                    }
                }
            }

            return snappedOrigin;
        }

        /// <summary>
        /// Dalga 2 — ulaşılan duraklardan hat boyunca flood fill (bekleme=0, ortalama otobüs hızı).
        /// </summary>
        private void PropagateTransitHops(
            List<StationPoint> stations,
            List<RouteWithStations> routes,
            Dictionary<string, double> bestTime,
            double maxSeconds,
            HashSet<string> transitUpdatedStations)
        {
            var stationLookup = stations.ToDictionary(s => s.Id);
            var routesByStation = new Dictionary<int, List<(RouteWithStations Route, int Index)>>();

            foreach (var route in routes)
            {
                for (var i = 0; i < route.Stations.Count; i++)
                {
                    var sid = route.Stations[i].Id;
                    if (!routesByStation.TryGetValue(sid, out var list))
                    {
                        list = new List<(RouteWithStations, int)>();
                        routesByStation[sid] = list;
                    }
                    list.Add((route, i));
                }
            }

            var queue = new Queue<int>();
            var enqueued = new HashSet<int>();

            foreach (var station in stations)
            {
                var key = $"s:{station.Id}";
                if (bestTime.TryGetValue(key, out var t) && double.IsFinite(t) && t <= maxSeconds)
                {
                    queue.Enqueue(station.Id);
                    enqueued.Add(station.Id);
                }
            }

            while (queue.Count > 0)
            {
                var fromId = queue.Dequeue();
                var fromKey = $"s:{fromId}";
                if (!bestTime.TryGetValue(fromKey, out var arrival) || !double.IsFinite(arrival))
                    continue;

                if (!routesByStation.TryGetValue(fromId, out var memberships))
                    continue;

                foreach (var (route, fromIndex) in memberships)
                {
                    for (var toIndex = fromIndex + 1; toIndex < route.Stations.Count; toIndex++)
                    {
                        var toStation = route.Stations[toIndex];
                        var toKey = $"s:{toStation.Id}";

                        // Yalnızca analiz alanındaki (hedef listesindeki) duraklar
                        if (!bestTime.ContainsKey(toKey) || !stationLookup.ContainsKey(toStation.Id))
                            continue;

                        var busSeconds = BusTravelSeconds(route, fromIndex, toIndex);
                        var newTime = arrival + busSeconds;
                        if (newTime > maxSeconds) break;

                        if (newTime + 1e-6 < bestTime[toKey])
                        {
                            bestTime[toKey] = newTime;
                            transitUpdatedStations.Add(toKey);

                            if (enqueued.Add(toStation.Id))
                                queue.Enqueue(toStation.Id);
                        }
                    }
                }
            }
        }

        /// <summary>Dalga 3 — otobüsle varılan duraktan yakındaki grid'lere OSRM foot (+ snap).</summary>
        private async Task ApplyOsrmFootFromStationToGridsAsync(
            double stationLat,
            double stationLon,
            double stationArrivalSeconds,
            List<TargetPoint> nearbyGrids,
            Dictionary<string, double> bestTime,
            double maxSeconds,
            CancellationToken cancellationToken)
        {
            for (var offset = 0; offset < nearbyGrids.Count; offset += OsrmBatchSize)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var batch = nearbyGrids.Skip(offset).Take(OsrmBatchSize).ToList();
                var points = new List<(double Lat, double Lon)> { (stationLat, stationLon) };
                points.AddRange(batch.Select(g => (g.Lat, g.Lon)));

                var table = await QueryOsrmFootTableAsync(points, cancellationToken);
                if (table == null) continue;

                for (var i = 0; i < batch.Count; i++)
                {
                    var idx = i + 1;
                    if (idx >= table.Durations.Count) break;
                    var walk = table.Durations[idx];
                    if (walk == null || !double.IsFinite(walk.Value)) continue;

                    var total = stationArrivalSeconds + walk.Value;
                    if (total > maxSeconds) continue;

                    var target = batch[i];
                    if (total + 1e-6 < bestTime[target.Key])
                        bestTime[target.Key] = total;

                    // Snap yoksa veya yeni yanıt varsa sokağa yapışık koordinatı güncelle
                    if (idx < table.Snapped.Count && table.Snapped[idx] is { } snap)
                    {
                        target.SnappedLon = snap.Lon;
                        target.SnappedLat = snap.Lat;
                    }
                }
            }
        }

        private static double BusTravelSeconds(RouteWithStations route, int fromIndex, int toIndex)
        {
            if (toIndex <= fromIndex) return 0;
            double meters = 0;
            for (var i = fromIndex; i < toIndex; i++)
            {
                var a = route.Stations[i];
                var b = route.Stations[i + 1];
                meters += ApproximateRoadDistanceMeters(a.Lat, a.Lon, b.Lat, b.Lon);
            }

            return meters / BusAverageSpeedMs;
        }

        private async Task<List<StationPoint>> LoadStationsInRadiusAsync(
            double lat,
            double lon,
            double radiusMeters,
            CancellationToken cancellationToken)
        {
            var degreeTolerance = radiusMeters / 111_320.0;
            var center = new Point(lon, lat) { SRID = 4326 };

            var raw = await _context.TransportStations
                .AsNoTracking()
                .Where(s => s.Geom != null && s.Geom.IsWithinDistance(center, degreeTolerance))
                .Select(s => new { s.Id, s.Name, Geom = s.Geom })
                .ToListAsync(cancellationToken);

            var list = new List<StationPoint>();
            foreach (var s in raw)
            {
                if (s.Geom == null) continue;
                var sLat = s.Geom.Y;
                var sLon = s.Geom.X;
                if (!IsValidLatLon(sLat, sLon)) continue;
                if (HaversineMeters(lat, lon, sLat, sLon) > radiusMeters) continue;
                list.Add(new StationPoint
                {
                    Id = s.Id,
                    Name = s.Name ?? string.Empty,
                    Lat = sLat,
                    Lon = sLon,
                });
            }

            return list;
        }

        private async Task<List<RouteWithStations>> LoadRoutesWithStationsAsync(
            CancellationToken cancellationToken)
        {
            var routes = await _context.TransportRoutes
                .AsNoTracking()
                .Include(r => r.Stations)
                .OrderBy(r => r.Name)
                .ToListAsync(cancellationToken);

            var result = new List<RouteWithStations>();
            foreach (var route in routes)
            {
                var ordered = route.Stations
                    .Where(s => !s.IsDeleted && s.Geom != null)
                    .OrderBy(s => s.OrderIndex)
                    .ThenBy(s => s.Id)
                    .Select(s => new StationPoint
                    {
                        Id = s.Id,
                        Name = s.Name ?? string.Empty,
                        Lat = s.Geom.Y,
                        Lon = s.Geom.X,
                    })
                    .ToList();

                if (ordered.Count < 2) continue;
                result.Add(new RouteWithStations
                {
                    RouteId = route.Id,
                    Name = route.Name ?? $"Hat {route.Id}",
                    Stations = ordered,
                });
            }

            return result;
        }

        /// <summary>
        /// OSRM foot /table — süreler + destinations[].location (sokağa snap).
        /// Index 0 = kaynak (sources=0); hedefler 1..n.
        /// </summary>
        private async Task<OsrmTableResult?> QueryOsrmFootTableAsync(
            IReadOnlyList<(double Lat, double Lon)> points,
            CancellationToken cancellationToken)
        {
            if (points.Count < 2) return null;

            var coordPath = string.Join(";", points.Select(p =>
                $"{p.Lon.ToString(CultureInfo.InvariantCulture)},{p.Lat.ToString(CultureInfo.InvariantCulture)}"));

            var baseUrl = _options.FootTableBaseUrl.TrimEnd('/');
            var requestUrl = $"{baseUrl}/{coordPath}?sources=0";

            using var response = await _httpClient.GetAsync(requestUrl, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "OSRM foot table başarısız. Status={Status} Body={Body}",
                    (int)response.StatusCode,
                    body.Length > 400 ? body[..400] : body);
                return null;
            }

            using var doc = JsonDocument.Parse(body);
            if (!doc.RootElement.TryGetProperty("durations", out var durationsEl)
                || durationsEl.GetArrayLength() == 0)
            {
                return null;
            }

            var sourceRow = durationsEl[0];
            var durations = new List<double?>(sourceRow.GetArrayLength());
            foreach (var cell in sourceRow.EnumerateArray())
            {
                if (cell.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                {
                    durations.Add(null);
                    continue;
                }

                durations.Add(cell.TryGetDouble(out var value) && double.IsFinite(value) ? value : null);
            }

            var snapped = new List<(double Lon, double Lat)?>(points.Count);
            if (doc.RootElement.TryGetProperty("destinations", out var destinationsEl)
                && destinationsEl.ValueKind == JsonValueKind.Array)
            {
                foreach (var dest in destinationsEl.EnumerateArray())
                {
                    if (!dest.TryGetProperty("location", out var loc)
                        || loc.ValueKind != JsonValueKind.Array
                        || loc.GetArrayLength() < 2)
                    {
                        snapped.Add(null);
                        continue;
                    }

                    var lon = loc[0].TryGetDouble(out var lonVal) ? lonVal : double.NaN;
                    var lat = loc[1].TryGetDouble(out var latVal) ? latVal : double.NaN;
                    if (!IsValidLatLon(lat, lon))
                    {
                        snapped.Add(null);
                        continue;
                    }

                    snapped.Add((lon, lat));
                }
            }

            // destinations eksikse uzunluğu durations ile hizala
            while (snapped.Count < durations.Count)
                snapped.Add(null);

            return new OsrmTableResult
            {
                Durations = durations,
                Snapped = snapped,
            };
        }

        private static List<(double Lat, double Lon)> GenerateSpatialGrid(
            double centerLat,
            double centerLon,
            double radiusMeters,
            double preferredStepMeters)
        {
            var step = preferredStepMeters;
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

            var points = new List<(double Lat, double Lon)>();
            for (var gridLat = centerLat - latDelta; gridLat <= centerLat + latDelta + latStep * 0.5; gridLat += latStep)
            {
                for (var gridLon = centerLon - lonDelta; gridLon <= centerLon + lonDelta + lonStep * 0.5; gridLon += lonStep)
                {
                    if (!IsValidLatLon(gridLat, gridLon)) continue;
                    if (HaversineMeters(centerLat, centerLon, gridLat, gridLon) > radiusMeters)
                        continue;
                    points.Add((gridLat, gridLon));
                }
            }

            return points;
        }

        private static double ApproximateRoadDistanceMeters(
            double lat1, double lon1, double lat2, double lon2) =>
            HaversineMeters(lat1, lon1, lat2, lon2) * RoadTortuosity;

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

        private enum TargetKind { Grid, Station }

        private sealed class TargetPoint
        {
            public string Key { get; set; } = string.Empty;
            public TargetKind Kind { get; set; }
            public int GridIndex { get; set; } = -1;
            public int StationId { get; set; }
            public double Lat { get; set; }
            public double Lon { get; set; }
            /// <summary>OSRM destinations[].location — sokağa snap edilmiş nokta.</summary>
            public double? SnappedLat { get; set; }
            public double? SnappedLon { get; set; }
        }

        private sealed class OsrmTableResult
        {
            public List<double?> Durations { get; set; } = new();
            /// <summary>OSRM destinations sırası — her eleman (lon, lat) veya null.</summary>
            public List<(double Lon, double Lat)?> Snapped { get; set; } = new();
        }

        private sealed class StationPoint
        {
            public int Id { get; set; }
            public string Name { get; set; } = string.Empty;
            public double Lat { get; set; }
            public double Lon { get; set; }
        }

        private sealed class RouteWithStations
        {
            public int RouteId { get; set; }
            public string Name { get; set; } = string.Empty;
            public List<StationPoint> Stations { get; set; } = new();
        }
    }
}
