using MapApp.API.Data;
using MapApp.API.Models;
using Microsoft.EntityFrameworkCore;

namespace MapApp.API.Routing
{
    /// <summary>
    /// FAZ 1 — Transit graf + Dijkstra ile en hızlı A→B rotası.
    /// Bekleme süresi 0; mesafe ≈ Haversine × 1.3; yürüme 5 km/h, otobüs 30 km/h.
    /// </summary>
    public class TransitRoutingService : ITransitRoutingService
    {
        private const double TortuosityFactor = 1.3;
        private const double WalkingSpeedMs = 5.0 / 3.6;   // ~1.388 m/s
        private const double TransitSpeedMs = 30.0 / 3.6;  // ~8.333 m/s
        private const double TransferMaxDistanceMeters = 300.0;
        private const int NearestStationCount = 5;

        private const string StartNodeId = "Start";
        private const string EndNodeId = "End";

        private readonly AppDbContext _context;
        private readonly ILogger<TransitRoutingService> _logger;

        public TransitRoutingService(AppDbContext context, ILogger<TransitRoutingService> logger)
        {
            _context = context;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<TransitRouteResult> GetDirections(IReadOnlyList<GeoCoord> points)
        {
            if (points == null || points.Count < 2)
            {
                return new TransitRouteResult
                {
                    Message = "En az iki nokta gönderilmelidir.",
                };
            }

            if (points.Any(point => point == null || !IsValidLatLon(point.Lat, point.Lon)))
            {
                return new TransitRouteResult
                {
                    Message = "Geçersiz rota koordinatı.",
                };
            }

            var routes = await _context.TransportRoutes
                .AsNoTracking()
                .Include(r => r.Stations)
                .OrderBy(r => r.Name)
                .ToListAsync();

            foreach (var route in routes)
            {
                route.Stations = route.Stations
                    .Where(s => !s.IsDeleted && s.Geom != null)
                    .OrderBy(s => s.OrderIndex)
                    .ThenBy(s => s.Id)
                    .ToList();
            }

            routes = routes.Where(r => r.Stations.Count >= 2).ToList();
            var routeNames = routes.ToDictionary(r => r.Id, r => r.Name ?? $"Hat {r.Id}");
            var combined = new TransitRouteResult();

            for (var legIndex = 0; legIndex < points.Count - 1; legIndex++)
            {
                var leg = GetDirectionsLeg(points[legIndex], points[legIndex + 1], routes, routeNames);
                if (leg.Steps.Count == 0)
                {
                    return new TransitRouteResult
                    {
                        Message = $"{legIndex + 1}. rota bacağı hesaplanamadı: {leg.Message ?? "Rota bulunamadı."}",
                    };
                }

                combined.Steps.AddRange(leg.Steps);
                combined.TotalDurationMinutes += leg.TotalDurationMinutes;
                combined.TotalDistanceMeters += leg.TotalDistanceMeters;
            }

            combined.TotalDurationMinutes = Math.Round(combined.TotalDurationMinutes, 1);
            combined.TotalDistanceMeters = Math.Round(combined.TotalDistanceMeters, 1);

            _logger.LogInformation(
                "Zincirlenmiş transit rota bulundu. Legs={LegCount}, Steps={StepCount}, DurationMin={Duration:F1}, DistanceM={Distance:F0}",
                points.Count - 1,
                combined.Steps.Count,
                combined.TotalDurationMinutes,
                combined.TotalDistanceMeters);

            return combined;
        }

        /// <inheritdoc />
        public async Task<IReadOnlyDictionary<string, double>> GetTravelTimesFromOriginAsync(
            GeoCoord origin,
            IReadOnlyList<(string Key, GeoCoord Coord)> destinations)
        {
            var result = new Dictionary<string, double>(StringComparer.Ordinal);
            if (origin == null || !IsValidLatLon(origin.Lat, origin.Lon) || destinations == null || destinations.Count == 0)
                return result;

            var routes = await _context.TransportRoutes
                .AsNoTracking()
                .Include(r => r.Stations)
                .OrderBy(r => r.Name)
                .ToListAsync();

            foreach (var route in routes)
            {
                route.Stations = route.Stations
                    .Where(s => !s.IsDeleted && s.Geom != null)
                    .OrderBy(s => s.OrderIndex)
                    .ThenBy(s => s.Id)
                    .ToList();
            }

            routes = routes.Where(r => r.Stations.Count >= 2).ToList();

            var (nodes, adjacency) = BuildBaseGraph(routes);

            nodes[StartNodeId] = new GraphNode
            {
                Id = StartNodeId,
                Lat = origin.Lat,
                Lon = origin.Lon,
                Name = "Başlangıç",
            };
            adjacency[StartNodeId] = new List<GraphEdge>();

            var stationNodes = nodes.Values
                .Where(n => n.StationId.HasValue)
                .ToList();

            var nearestToStart = stationNodes
                .Select(station => new
                {
                    Station = station,
                    Distance = ApproximateRoadDistanceMeters(origin.Lat, origin.Lon, station.Lat, station.Lon),
                })
                .OrderBy(item => item.Distance)
                .Take(NearestStationCount);

            foreach (var item in nearestToStart)
            {
                adjacency[StartNodeId].Add(new GraphEdge
                {
                    TargetNodeId = item.Station.Id,
                    DistanceMeters = item.Distance,
                    Weight = DurationMinutes(item.Distance, WalkingSpeedMs),
                    Type = EdgeType.Walk,
                });
            }

            var endKeys = new List<(string EndNodeId, string DestKey)>();

            foreach (var (key, coord) in destinations)
            {
                if (string.IsNullOrWhiteSpace(key) || coord == null || !IsValidLatLon(coord.Lat, coord.Lon))
                    continue;

                var endId = $"End:{key}";
                nodes[endId] = new GraphNode
                {
                    Id = endId,
                    Lat = coord.Lat,
                    Lon = coord.Lon,
                    Name = key,
                };
                adjacency[endId] = new List<GraphEdge>();

                var nearestToEnd = stationNodes
                    .Select(station => new
                    {
                        Station = station,
                        Distance = ApproximateRoadDistanceMeters(station.Lat, station.Lon, coord.Lat, coord.Lon),
                    })
                    .OrderBy(item => item.Distance)
                    .Take(NearestStationCount);

                foreach (var item in nearestToEnd)
                {
                    if (!adjacency.TryGetValue(item.Station.Id, out var edges))
                    {
                        edges = new List<GraphEdge>();
                        adjacency[item.Station.Id] = edges;
                    }

                    edges.Add(new GraphEdge
                    {
                        TargetNodeId = endId,
                        DistanceMeters = item.Distance,
                        Weight = DurationMinutes(item.Distance, WalkingSpeedMs),
                        Type = EdgeType.Walk,
                    });
                }

                var directWalk = ApproximateRoadDistanceMeters(origin.Lat, origin.Lon, coord.Lat, coord.Lon);
                adjacency[StartNodeId].Add(new GraphEdge
                {
                    TargetNodeId = endId,
                    DistanceMeters = directWalk,
                    Weight = DurationMinutes(directWalk, WalkingSpeedMs),
                    Type = EdgeType.Walk,
                });

                endKeys.Add((endId, key));
            }

            if (endKeys.Count == 0)
                return result;

            var distances = DijkstraAllDistances(StartNodeId, nodes, adjacency);
            foreach (var (endId, destKey) in endKeys)
            {
                if (distances.TryGetValue(endId, out var minutes) && double.IsFinite(minutes))
                    result[destKey] = minutes;
            }

            return result;
        }

        private static TransitRouteResult GetDirectionsLeg(
            GeoCoord start,
            GeoCoord end,
            List<TransportRoute> routes,
            Dictionary<int, string> routeNames)
        {
            var startLat = start.Lat;
            var startLon = start.Lon;
            var endLat = end.Lat;
            var endLon = end.Lon;

            var (nodes, adjacency) = BuildBaseGraph(routes);

            // Sanal Start / End
            nodes[StartNodeId] = new GraphNode
            {
                Id = StartNodeId,
                Lat = startLat,
                Lon = startLon,
                Name = "Başlangıç",
            };
            nodes[EndNodeId] = new GraphNode
            {
                Id = EndNodeId,
                Lat = endLat,
                Lon = endLon,
                Name = "Varış",
            };
            adjacency[StartNodeId] = new List<GraphEdge>();
            if (!adjacency.ContainsKey(EndNodeId))
                adjacency[EndNodeId] = new List<GraphEdge>();

            var stationNodes = nodes.Values
                .Where(n => n.StationId.HasValue)
                .ToList();

            // Başlangıçtan mesafe sınırı olmadan en yakın 5 durağa yürüme bağlantısı.
            var nearestToStart = stationNodes
                .Select(station => new
                {
                    Station = station,
                    Distance = ApproximateRoadDistanceMeters(startLat, startLon, station.Lat, station.Lon),
                })
                .OrderBy(item => item.Distance)
                .Take(NearestStationCount);

            foreach (var item in nearestToStart)
            {
                adjacency[StartNodeId].Add(new GraphEdge
                {
                    TargetNodeId = item.Station.Id,
                    DistanceMeters = item.Distance,
                    Weight = DurationMinutes(item.Distance, WalkingSpeedMs),
                    Type = EdgeType.Walk,
                });
            }

            // Bitişe mesafe sınırı olmadan en yakın 5 duraktan yürüme bağlantısı.
            var nearestToEnd = stationNodes
                .Select(station => new
                {
                    Station = station,
                    Distance = ApproximateRoadDistanceMeters(station.Lat, station.Lon, endLat, endLon),
                })
                .OrderBy(item => item.Distance)
                .Take(NearestStationCount);

            foreach (var item in nearestToEnd)
            {
                if (!adjacency.TryGetValue(item.Station.Id, out var edges))
                {
                    edges = new List<GraphEdge>();
                    adjacency[item.Station.Id] = edges;
                }

                edges.Add(new GraphEdge
                {
                    TargetNodeId = EndNodeId,
                    DistanceMeters = item.Distance,
                    Weight = DurationMinutes(item.Distance, WalkingSpeedMs),
                    Type = EdgeType.Walk,
                });
            }

            // Her zaman doğrudan yürüme alternatifi; transit mantıksızsa Dijkstra bunu seçer.
            var directWalk = ApproximateRoadDistanceMeters(startLat, startLon, endLat, endLon);
            adjacency[StartNodeId].Add(new GraphEdge
            {
                TargetNodeId = EndNodeId,
                DistanceMeters = directWalk,
                Weight = DurationMinutes(directWalk, WalkingSpeedMs),
                Type = EdgeType.Walk,
            });

            var path = Dijkstra(StartNodeId, EndNodeId, nodes, adjacency);
            if (path == null || path.Count < 2)
            {
                return new TransitRouteResult
                {
                    Message = "Bu noktalar arasında uygun bir toplu taşıma rotası bulunamadı.",
                };
            }

            var steps = BuildSteps(path, nodes, adjacency, routeNames);
            var totalDuration = steps.Sum(s => s.DurationMinutes);
            var totalDistance = steps.Sum(s => s.DistanceMeters);

            return new TransitRouteResult
            {
                TotalDurationMinutes = Math.Round(totalDuration, 1),
                TotalDistanceMeters = Math.Round(totalDistance, 1),
                Steps = steps,
            };
        }

        /// <summary>Durak düğümleri + transit + transfer kenarları.</summary>
        private static (Dictionary<string, GraphNode> Nodes, Dictionary<string, List<GraphEdge>> Adjacency)
            BuildBaseGraph(List<TransportRoute> routes)
        {
            var nodes = new Dictionary<string, GraphNode>(StringComparer.Ordinal);
            var adjacency = new Dictionary<string, List<GraphEdge>>(StringComparer.Ordinal);

            List<GraphEdge> EdgesOf(string nodeId)
            {
                if (!adjacency.TryGetValue(nodeId, out var list))
                {
                    list = new List<GraphEdge>();
                    adjacency[nodeId] = list;
                }
                return list;
            }

            // Transit kenarları — hat içi sıralı duraklar
            foreach (var route in routes)
            {
                var stations = route.Stations.ToList();
                for (var i = 0; i < stations.Count; i++)
                {
                    var station = stations[i];
                    var nodeId = StationNodeId(station.Id);
                    if (!nodes.ContainsKey(nodeId))
                    {
                        nodes[nodeId] = new GraphNode
                        {
                            Id = nodeId,
                            Lat = station.Geom.Y,
                            Lon = station.Geom.X,
                            RouteId = route.Id,
                            StationId = station.Id,
                            Name = string.IsNullOrWhiteSpace(station.Name)
                                ? $"Durak {station.Id}"
                                : station.Name.Trim(),
                        };
                    }

                    if (i >= stations.Count - 1) continue;

                    var next = stations[i + 1];
                    var nextId = StationNodeId(next.Id);
                    if (!nodes.ContainsKey(nextId))
                    {
                        nodes[nextId] = new GraphNode
                        {
                            Id = nextId,
                            Lat = next.Geom.Y,
                            Lon = next.Geom.X,
                            RouteId = route.Id,
                            StationId = next.Id,
                            Name = string.IsNullOrWhiteSpace(next.Name)
                                ? $"Durak {next.Id}"
                                : next.Name.Trim(),
                        };
                    }

                    var dist = ApproximateRoadDistanceMeters(
                        station.Geom.Y, station.Geom.X,
                        next.Geom.Y, next.Geom.X);

                    EdgesOf(nodeId).Add(new GraphEdge
                    {
                        TargetNodeId = nextId,
                        DistanceMeters = dist,
                        Weight = DurationMinutes(dist, TransitSpeedMs),
                        Type = EdgeType.Transit,
                        RouteId = route.Id,
                    });
                }
            }

            // Transfer kenarları — farklı hat, ≤ 300 m
            var stationList = nodes.Values.Where(n => n.StationId.HasValue).ToList();
            for (var i = 0; i < stationList.Count; i++)
            {
                for (var j = i + 1; j < stationList.Count; j++)
                {
                    var a = stationList[i];
                    var b = stationList[j];
                    if (a.RouteId == b.RouteId) continue;

                    var dist = ApproximateRoadDistanceMeters(a.Lat, a.Lon, b.Lat, b.Lon);
                    if (dist > TransferMaxDistanceMeters) continue;

                    var weight = DurationMinutes(dist, WalkingSpeedMs);
                    EdgesOf(a.Id).Add(new GraphEdge
                    {
                        TargetNodeId = b.Id,
                        DistanceMeters = dist,
                        Weight = weight,
                        Type = EdgeType.Transfer,
                    });
                    EdgesOf(b.Id).Add(new GraphEdge
                    {
                        TargetNodeId = a.Id,
                        DistanceMeters = dist,
                        Weight = weight,
                        Type = EdgeType.Transfer,
                    });
                }
            }

            return (nodes, adjacency);
        }

        /// <summary>Dijkstra — minimum Weight (dakika).</summary>
        private static List<string>? Dijkstra(
            string startId,
            string endId,
            Dictionary<string, GraphNode> nodes,
            Dictionary<string, List<GraphEdge>> adjacency)
        {
            var dist = new Dictionary<string, double>(StringComparer.Ordinal);
            var prev = new Dictionary<string, string?>(StringComparer.Ordinal);
            var pq = new PriorityQueue<string, double>();

            foreach (var id in nodes.Keys)
            {
                dist[id] = double.PositiveInfinity;
                prev[id] = null;
            }

            dist[startId] = 0;
            pq.Enqueue(startId, 0);

            while (pq.Count > 0)
            {
                pq.TryDequeue(out var u, out var priority);
                if (u == null) continue;
                if (priority > dist[u] + 1e-9) continue;
                if (u == endId) break;

                if (!adjacency.TryGetValue(u, out var edges)) continue;

                foreach (var edge in edges)
                {
                    if (!dist.ContainsKey(edge.TargetNodeId)) continue;
                    var alt = dist[u] + edge.Weight;
                    if (alt + 1e-9 < dist[edge.TargetNodeId])
                    {
                        dist[edge.TargetNodeId] = alt;
                        prev[edge.TargetNodeId] = u;
                        pq.Enqueue(edge.TargetNodeId, alt);
                    }
                }
            }

            if (!dist.TryGetValue(endId, out var endDist) || double.IsPositiveInfinity(endDist))
                return null;

            var path = new List<string>();
            string? cursor = endId;
            while (cursor != null)
            {
                path.Add(cursor);
                prev.TryGetValue(cursor, out cursor);
            }

            path.Reverse();
            if (path.Count == 0 || path[0] != startId)
                return null;

            return path;
        }

        /// <summary>Tek kaynaktan tüm düğümlere minimum süre (dakika) — erken çıkış yok.</summary>
        private static Dictionary<string, double> DijkstraAllDistances(
            string startId,
            Dictionary<string, GraphNode> nodes,
            Dictionary<string, List<GraphEdge>> adjacency)
        {
            var dist = new Dictionary<string, double>(StringComparer.Ordinal);
            var pq = new PriorityQueue<string, double>();

            foreach (var id in nodes.Keys)
                dist[id] = double.PositiveInfinity;

            dist[startId] = 0;
            pq.Enqueue(startId, 0);

            while (pq.Count > 0)
            {
                pq.TryDequeue(out var u, out var priority);
                if (u == null) continue;
                if (priority > dist[u] + 1e-9) continue;
                if (!adjacency.TryGetValue(u, out var edges)) continue;

                foreach (var edge in edges)
                {
                    if (!dist.ContainsKey(edge.TargetNodeId)) continue;
                    var alt = dist[u] + edge.Weight;
                    if (alt + 1e-9 < dist[edge.TargetNodeId])
                    {
                        dist[edge.TargetNodeId] = alt;
                        pq.Enqueue(edge.TargetNodeId, alt);
                    }
                }
            }

            return dist;
        }

        /// <summary>Path → birleştirilmiş TransitStep listesi.</summary>
        private static List<TransitStep> BuildSteps(
            List<string> path,
            Dictionary<string, GraphNode> nodes,
            Dictionary<string, List<GraphEdge>> adjacency,
            Dictionary<int, string> routeNames)
        {
            var raw = new List<(GraphNode From, GraphNode To, GraphEdge Edge)>();

            for (var i = 0; i < path.Count - 1; i++)
            {
                var fromId = path[i];
                var toId = path[i + 1];
                if (!nodes.TryGetValue(fromId, out var from) || !nodes.TryGetValue(toId, out var to))
                    continue;

                var edge = FindEdge(adjacency, fromId, toId);
                if (edge == null) continue;
                raw.Add((from, to, edge));
            }

            var steps = new List<TransitStep>();
            var index = 0;
            while (index < raw.Count)
            {
                var (from, to, edge) = raw[index];

                if (edge.Type == EdgeType.Transit && edge.RouteId.HasValue)
                {
                    var routeId = edge.RouteId.Value;
                    var segmentStart = from;
                    var segmentEnd = to;
                    var totalDist = edge.DistanceMeters;
                    var totalDur = edge.Weight;
                    var stopHops = 1;
                    var j = index + 1;

                    while (j < raw.Count
                           && raw[j].Edge.Type == EdgeType.Transit
                           && raw[j].Edge.RouteId == routeId)
                    {
                        totalDist += raw[j].Edge.DistanceMeters;
                        totalDur += raw[j].Edge.Weight;
                        segmentEnd = raw[j].To;
                        stopHops++;
                        j++;
                    }

                    var routeName = routeNames.TryGetValue(routeId, out var name)
                        ? name
                        : $"Hat {routeId}";

                    steps.Add(new TransitStep
                    {
                        Type = EdgeType.Transit,
                        RouteId = routeId,
                        StopCount = stopHops,
                        DistanceMeters = Math.Round(totalDist, 1),
                        DurationMinutes = Math.Round(totalDur, 1),
                        StartNodeName = segmentStart.Name,
                        EndNodeName = segmentEnd.Name,
                        StartCoord = new GeoCoord { Lat = segmentStart.Lat, Lon = segmentStart.Lon },
                        EndCoord = new GeoCoord { Lat = segmentEnd.Lat, Lon = segmentEnd.Lon },
                        Instruction = stopHops == 1
                            ? $"'{routeName}' hattına bin, {segmentEnd.Name} durağına git"
                            : $"'{routeName}' hattına bin, {stopHops} durak git ({segmentStart.Name} → {segmentEnd.Name})",
                    });

                    index = j;
                    continue;
                }

                if (edge.Type == EdgeType.Transfer)
                {
                    steps.Add(new TransitStep
                    {
                        Type = EdgeType.Transfer,
                        DistanceMeters = Math.Round(edge.DistanceMeters, 1),
                        DurationMinutes = Math.Round(edge.Weight, 1),
                        StartNodeName = from.Name,
                        EndNodeName = to.Name,
                        StartCoord = new GeoCoord { Lat = from.Lat, Lon = from.Lon },
                        EndCoord = new GeoCoord { Lat = to.Lat, Lon = to.Lon },
                        Instruction = $"Aktarma: {to.Name} durağına yürü",
                    });
                }
                else
                {
                    // Walk — Start→durak, durak→End veya doğrudan A→B
                    string instruction;
                    if (from.Id == StartNodeId && to.Id == EndNodeId)
                        instruction = "Hedefe yürü";
                    else if (from.Id == StartNodeId)
                        instruction = $"{to.Name} durağına yürü";
                    else if (to.Id == EndNodeId)
                        instruction = "Hedefe yürü";
                    else
                        instruction = $"{to.Name} noktasına yürü";

                    steps.Add(new TransitStep
                    {
                        Type = EdgeType.Walk,
                        DistanceMeters = Math.Round(edge.DistanceMeters, 1),
                        DurationMinutes = Math.Round(edge.Weight, 1),
                        StartNodeName = from.Name,
                        EndNodeName = to.Name,
                        StartCoord = new GeoCoord { Lat = from.Lat, Lon = from.Lon },
                        EndCoord = new GeoCoord { Lat = to.Lat, Lon = to.Lon },
                        Instruction = instruction,
                    });
                }

                index++;
            }

            return steps;
        }

        private static GraphEdge? FindEdge(
            Dictionary<string, List<GraphEdge>> adjacency,
            string fromId,
            string toId)
        {
            if (!adjacency.TryGetValue(fromId, out var edges))
                return null;

            // Aynı hedefe birden fazla kenar olabilir — en düşük Weight'i seç
            GraphEdge? best = null;
            foreach (var edge in edges)
            {
                if (!string.Equals(edge.TargetNodeId, toId, StringComparison.Ordinal))
                    continue;
                if (best == null || edge.Weight < best.Weight)
                    best = edge;
            }

            return best;
        }

        private static string StationNodeId(int stationId) => $"s:{stationId}";

        private static double DurationMinutes(double distanceMeters, double speedMs)
        {
            if (speedMs <= 0 || distanceMeters <= 0) return 0;
            return (distanceMeters / speedMs) / 60.0;
        }

        /// <summary>Haversine × tortuosity (1.3) — yaklaşık yol mesafesi (metre).</summary>
        private static double ApproximateRoadDistanceMeters(
            double lat1, double lon1, double lat2, double lon2)
            => HaversineMeters(lat1, lon1, lat2, lon2) * TortuosityFactor;

        private static double HaversineMeters(double lat1, double lon1, double lat2, double lon2)
        {
            const double R = 6371000.0;
            var φ1 = DegreesToRadians(lat1);
            var φ2 = DegreesToRadians(lat2);
            var Δφ = DegreesToRadians(lat2 - lat1);
            var Δλ = DegreesToRadians(lon2 - lon1);

            var a = Math.Sin(Δφ / 2) * Math.Sin(Δφ / 2)
                    + Math.Cos(φ1) * Math.Cos(φ2)
                    * Math.Sin(Δλ / 2) * Math.Sin(Δλ / 2);
            var c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
            return R * c;
        }

        private static double DegreesToRadians(double degrees) => degrees * Math.PI / 180.0;

        private static bool IsValidLatLon(double lat, double lon)
            => lat is >= -90 and <= 90 && lon is >= -180 and <= 180;
    }
}
