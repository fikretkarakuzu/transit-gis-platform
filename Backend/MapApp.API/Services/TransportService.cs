using MapApp.API.Data;
using MapApp.API.DTOs;
using MapApp.API.Models;
using MapApp.API.Models.Entities;
using MapApp.API.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace MapApp.API.Services
{
    /// <summary>
    /// Ulaşım güzergahı / durak CRUD — WKT (EPSG:4326) ile PostGIS LineString/Point.
    /// </summary>
    public class TransportService : ITransportService
    {
        private readonly AppDbContext _context;
        private readonly IAdminService _adminService;
        private readonly ILogger<TransportService> _logger;
        private readonly WKTReader _wktReader = new();
        private readonly WKTWriter _wktWriter = new();

        public TransportService(
            AppDbContext context,
            IAdminService adminService,
            ILogger<TransportService> logger)
        {
            _context = context;
            _adminService = adminService;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<RouteResponse>> CreateRouteBulkAsync(
            RouteBulkCreateRequest request,
            int? actorUserId = null)
        {
            if (request == null)
                return MapServiceResult<RouteResponse>.Failure("İstek gövdesi boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.Name))
                return MapServiceResult<RouteResponse>.Failure("Güzergah adı boş olamaz.", 400);

            if (request.Stations == null || request.Stations.Count == 0)
                return MapServiceResult<RouteResponse>.Failure("En az bir durak gönderilmelidir.", 400);

            var color = string.IsNullOrWhiteSpace(request.Color) ? "#3388ff" : request.Color.Trim();
            if (!color.StartsWith('#'))
                color = $"#{color}";

            var stations = new List<TransportStation>();
            foreach (var item in request.Stations.OrderBy(s => s.OrderIndex))
            {
                if (string.IsNullOrWhiteSpace(item.Name))
                    return MapServiceResult<RouteResponse>.Failure("Durak adı boş olamaz.", 400);

                if (string.IsNullOrWhiteSpace(item.StationWkt))
                    return MapServiceResult<RouteResponse>.Failure("StationWkt boş olamaz.", 400);

                Point stationGeom;
                try
                {
                    var parsed = _wktReader.Read(item.StationWkt.Trim());
                    if (parsed is not Point point || point.IsEmpty)
                        return MapServiceResult<RouteResponse>.Failure(
                            $"Durak \"{item.Name}\" için StationWkt geçerli bir Point olmalıdır.", 400);

                    stationGeom = point;
                    stationGeom.SRID = 4326;
                }
                catch (ParseException ex)
                {
                    _logger.LogWarning(ex, "Transport StationWkt parse hatası. Name: {Name}", item.Name);
                    return MapServiceResult<RouteResponse>.Failure(
                        $"Durak \"{item.Name}\" için geçersiz WKT formatı.", 400);
                }

                stations.Add(new TransportStation
                {
                    Name = item.Name.Trim(),
                    OrderIndex = item.OrderIndex,
                    Geom = stationGeom,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    CreatedByUserId = actorUserId,
                });
            }

            await using var transaction = await _context.Database.BeginTransactionAsync();
            try
            {
                // Manuel güzergah geometrisi yok — yalnızca ad/renk + duraklar; OSRM ayrıca kaydedilir.
                var route = new TransportRoute
                {
                    Name = request.Name.Trim(),
                    Color = color,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    CreatedByUserId = actorUserId,
                    Stations = stations,
                };

                _context.TransportRoutes.Add(route);
                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                _logger.LogInformation(
                    "Ulaşım güzergahı kaydedildi. RouteId: {RouteId}, StationCount: {Count}",
                    route.Id, stations.Count);

                await TryLogTransportAsync(
                    actorUserId,
                    $"{await GetUsernameAsync(actorUserId)} kullanıcısı '{route.Name}' güzergahını oluşturdu",
                    route.Name,
                    route.Color,
                    geometry: null);

                return MapServiceResult<RouteResponse>.Success(ToRouteResponse(route), 201);
            }
            catch (Exception ex)
            {
                await transaction.RollbackAsync();
                _logger.LogError(ex, "Ulaşım güzergahı toplu kayıt hatası.");
                return MapServiceResult<RouteResponse>.Failure("Güzergah kaydedilemedi.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<RouteResponse>>> GetAllRoutesAsync()
        {
            try
            {
                // Soft-delete global filter IsDeleted=false uygular
                var routes = await _context.TransportRoutes
                    .AsNoTracking()
                    .Include(r => r.Stations)
                    .OrderBy(r => r.Name)
                    .ToListAsync();

                var result = routes
                    .Select(r =>
                    {
                        // Soft-delete: yalnızca aktif duraklar (global filter + açık şart)
                        r.Stations = r.Stations
                            .Where(s => !s.IsDeleted)
                            .OrderBy(s => s.OrderIndex)
                            .ThenBy(s => s.Id)
                            .ToList();
                        return ToRouteResponse(r);
                    })
                    .ToList();

                return MapServiceResult<List<RouteResponse>>.Success(result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Ulaşım güzergahları listelenirken hata.");
                return MapServiceResult<List<RouteResponse>>.Failure("Güzergahlar alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<StationResponse>> AddStationAsync(
            StationCreateRequest request,
            int? actorUserId = null)
        {
            if (request == null)
                return MapServiceResult<StationResponse>.Failure("İstek gövdesi boş olamaz.", 400);

            if (request.RouteId <= 0)
                return MapServiceResult<StationResponse>.Failure("Geçerli bir RouteId gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.Name))
                return MapServiceResult<StationResponse>.Failure("Durak adı boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.StationWkt))
                return MapServiceResult<StationResponse>.Failure("StationWkt boş olamaz.", 400);

            var routeExists = await _context.TransportRoutes
                .AnyAsync(r => r.Id == request.RouteId);
            if (!routeExists)
                return MapServiceResult<StationResponse>.Failure("Güzergah bulunamadı.", 404);

            Point stationGeom;
            try
            {
                var parsed = _wktReader.Read(request.StationWkt.Trim());
                if (parsed is not Point point || point.IsEmpty)
                    return MapServiceResult<StationResponse>.Failure("StationWkt geçerli bir Point olmalıdır.", 400);

                stationGeom = point;
                stationGeom.SRID = 4326;
            }
            catch (ParseException ex)
            {
                _logger.LogWarning(ex, "Transport StationWkt parse hatası.");
                return MapServiceResult<StationResponse>.Failure("Geçersiz durak WKT formatı.", 400);
            }

            var existingStations = await _context.TransportStations
                .Where(s => s.TransportRouteId == request.RouteId)
                .OrderBy(s => s.OrderIndex)
                .ThenBy(s => s.Id)
                .ToListAsync();

            int orderIndex;
            if (request.OrderIndex.HasValue)
            {
                orderIndex = Math.Clamp(request.OrderIndex.Value, 0, existingStations.Count);
                foreach (var existing in existingStations.Where(s => s.OrderIndex >= orderIndex))
                {
                    existing.OrderIndex += 1;
                }
            }
            else
            {
                var maxOrder = existingStations.Count > 0
                    ? existingStations.Max(s => s.OrderIndex)
                    : -1;
                orderIndex = maxOrder + 1;
            }

            var station = new TransportStation
            {
                TransportRouteId = request.RouteId,
                Name = request.Name.Trim(),
                Geom = stationGeom,
                OrderIndex = orderIndex,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                CreatedByUserId = actorUserId,
            };

            _context.TransportStations.Add(station);

            var parentRoute = await _context.TransportRoutes.FirstOrDefaultAsync(r => r.Id == request.RouteId);
            if (parentRoute != null)
                parentRoute.ModifiedByUserId = actorUserId;

            await _context.SaveChangesAsync();

            _logger.LogInformation(
                "Ulaşım durağı eklendi. RouteId: {RouteId}, StationId: {StationId}, OrderIndex: {OrderIndex}",
                request.RouteId, station.Id, station.OrderIndex);

            var routeLabel = parentRoute?.Name ?? $"#{request.RouteId}";
            var username = await GetUsernameAsync(actorUserId);
            await TryLogTransportAsync(
                actorUserId,
                $"{username} kullanıcısı '{routeLabel}' güzergahına '{station.Name}' durağını ekledi",
                routeLabel,
                parentRoute?.Color,
                station.Geom);

            return MapServiceResult<StationResponse>.Success(ToStationResponse(station), 201);
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<RouteResponse>> ReorderStationsAsync(
            int routeId,
            RouteReorderRequest request,
            int? actorUserId = null)
        {
            if (routeId <= 0)
                return MapServiceResult<RouteResponse>.Failure("Geçerli bir güzergah kimliği gerekir.", 400);

            if (request?.StationIds == null || request.StationIds.Count == 0)
                return MapServiceResult<RouteResponse>.Failure("En az bir durak kimliği gönderilmelidir.", 400);

            var route = await _context.TransportRoutes
                .Include(r => r.Stations)
                .FirstOrDefaultAsync(r => r.Id == routeId);

            if (route == null)
                return MapServiceResult<RouteResponse>.Failure("Güzergah bulunamadı.", 404);

            var stationById = route.Stations.ToDictionary(s => s.Id);
            var seen = new HashSet<int>();

            for (var i = 0; i < request.StationIds.Count; i++)
            {
                var stationId = request.StationIds[i];
                if (!stationById.TryGetValue(stationId, out var station))
                {
                    return MapServiceResult<RouteResponse>.Failure(
                        $"Durak {stationId} bu güzergaha ait değil.", 400);
                }

                if (!seen.Add(stationId))
                {
                    return MapServiceResult<RouteResponse>.Failure(
                        $"Tekrarlanan durak kimliği: {stationId}", 400);
                }

                station.OrderIndex = i;
                station.ModifiedByUserId = actorUserId;
            }

            if (seen.Count != route.Stations.Count)
            {
                return MapServiceResult<RouteResponse>.Failure(
                    "Tüm durak kimlikleri eksiksiz gönderilmelidir.", 400);
            }

            route.ModifiedByUserId = actorUserId;
            await _context.SaveChangesAsync();

            route.Stations = route.Stations
                .OrderBy(s => s.OrderIndex)
                .ThenBy(s => s.Id)
                .ToList();

            _logger.LogInformation("Güzergah durak sırası güncellendi. RouteId: {RouteId}", routeId);

            var username = await GetUsernameAsync(actorUserId);
            await TryLogTransportAsync(
                actorUserId,
                $"{username} kullanıcısı '{route.Name}' güzergahının durak sırasını güncelledi",
                route.Name,
                route.Color);

            return MapServiceResult<RouteResponse>.Success(ToRouteResponse(route));
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<RouteResponse>> GetRouteByIdAsync(int routeId)
        {
            if (routeId <= 0)
                return MapServiceResult<RouteResponse>.Failure("Geçerli bir güzergah kimliği gerekir.", 400);

            try
            {
                var route = await _context.TransportRoutes
                    .AsNoTracking()
                    .Include(r => r.Stations)
                    .FirstOrDefaultAsync(r => r.Id == routeId);

                if (route == null)
                    return MapServiceResult<RouteResponse>.Failure("Güzergah bulunamadı.", 404);

                route.Stations = route.Stations
                    .Where(s => !s.IsDeleted)
                    .OrderBy(s => s.OrderIndex)
                    .ThenBy(s => s.Id)
                    .ToList();

                return MapServiceResult<RouteResponse>.Success(ToRouteResponse(route));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Güzergah getirme hatası. RouteId: {RouteId}", routeId);
                return MapServiceResult<RouteResponse>.Failure("Güzergah alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<RouteResponse>> UpdateRouteFullAsync(
            int routeId,
            RouteFullUpdateRequest request,
            int? actorUserId = null)
        {
            if (routeId <= 0)
                return MapServiceResult<RouteResponse>.Failure("Geçerli bir güzergah kimliği gerekir.", 400);

            if (request == null)
                return MapServiceResult<RouteResponse>.Failure("İstek gövdesi boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.Name))
                return MapServiceResult<RouteResponse>.Failure("Güzergah adı boş olamaz.", 400);

            var route = await _context.TransportRoutes
                .Include(r => r.Stations)
                .FirstOrDefaultAsync(r => r.Id == routeId);

            if (route == null)
                return MapServiceResult<RouteResponse>.Failure("Güzergah bulunamadı.", 404);

            var color = string.IsNullOrWhiteSpace(request.Color) ? route.Color : request.Color.Trim();
            if (!color.StartsWith('#'))
                color = $"#{color}";

            var stationsPayload = request.Stations ?? new List<StationUpdateItem>();
            var existingById = route.Stations.ToDictionary(s => s.Id);

            await using var transaction = await _context.Database.BeginTransactionAsync();
            try
            {
                route.Name = request.Name.Trim();
                route.Color = color;
                route.ModifiedByUserId = actorUserId;

                // Soft-delete işaretlenenler
                foreach (var item in stationsPayload.Where(s => s.IsDeleted && s.Id.HasValue))
                {
                    if (!existingById.TryGetValue(item.Id!.Value, out var station))
                        continue;
                    station.IsDeleted = true;
                    station.IsActive = false;
                    station.ModifiedByUserId = actorUserId;
                }

                var activeItems = stationsPayload
                    .Where(s => !s.IsDeleted)
                    .OrderBy(s => s.OrderIndex)
                    .ToList();

                for (var i = 0; i < activeItems.Count; i++)
                {
                    var item = activeItems[i];
                    if (string.IsNullOrWhiteSpace(item.Name))
                        return MapServiceResult<RouteResponse>.Failure("Durak adı boş olamaz.", 400);

                    if (item.Id.HasValue)
                    {
                        if (!existingById.TryGetValue(item.Id.Value, out var station) || station.IsDeleted)
                            return MapServiceResult<RouteResponse>.Failure($"Durak {item.Id} bulunamadı.", 400);

                        station.Name = item.Name.Trim();
                        station.OrderIndex = i;
                        station.ModifiedByUserId = actorUserId;

                        if (!string.IsNullOrWhiteSpace(item.StationWkt))
                        {
                            try
                            {
                                var parsed = _wktReader.Read(item.StationWkt.Trim());
                                if (parsed is not Point point || point.IsEmpty)
                                    return MapServiceResult<RouteResponse>.Failure(
                                        $"Durak \"{item.Name}\" için StationWkt geçerli bir Point olmalıdır.", 400);
                                point.SRID = 4326;
                                station.Geom = point;
                            }
                            catch (ParseException ex)
                            {
                                _logger.LogWarning(ex, "StationWkt parse hatası. StationId: {Id}", item.Id);
                                return MapServiceResult<RouteResponse>.Failure(
                                    $"Durak \"{item.Name}\" için geçersiz WKT formatı.", 400);
                            }
                        }
                    }
                    else
                    {
                        if (string.IsNullOrWhiteSpace(item.StationWkt))
                            return MapServiceResult<RouteResponse>.Failure(
                                $"Yeni durak \"{item.Name}\" için StationWkt zorunludur.", 400);

                        Point stationGeom;
                        try
                        {
                            var parsed = _wktReader.Read(item.StationWkt.Trim());
                            if (parsed is not Point point || point.IsEmpty)
                                return MapServiceResult<RouteResponse>.Failure(
                                    $"Durak \"{item.Name}\" için StationWkt geçerli bir Point olmalıdır.", 400);
                            stationGeom = point;
                            stationGeom.SRID = 4326;
                        }
                        catch (ParseException ex)
                        {
                            _logger.LogWarning(ex, "Yeni durak StationWkt parse hatası.");
                            return MapServiceResult<RouteResponse>.Failure(
                                $"Durak \"{item.Name}\" için geçersiz WKT formatı.", 400);
                        }

                        route.Stations.Add(new TransportStation
                        {
                            Name = item.Name.Trim(),
                            OrderIndex = i,
                            Geom = stationGeom,
                            IsActive = true,
                            CreatedAt = DateTime.UtcNow,
                            CreatedByUserId = actorUserId,
                        });
                    }
                }

                await _context.SaveChangesAsync();
                await transaction.CommitAsync();

                // Soft-deleted olanları yanıtta gösterme
                route.Stations = route.Stations
                    .Where(s => !s.IsDeleted)
                    .OrderBy(s => s.OrderIndex)
                    .ThenBy(s => s.Id)
                    .ToList();

                _logger.LogInformation("Güzergah tam güncelleme tamamlandı. RouteId: {RouteId}", routeId);

                var username = await GetUsernameAsync(actorUserId);
                await TryLogTransportAsync(
                    actorUserId,
                    $"{username} kullanıcısı '{route.Name}' güzergahını güncelledi",
                    route.Name,
                    route.Color);

                return MapServiceResult<RouteResponse>.Success(ToRouteResponse(route));
            }
            catch (Exception ex)
            {
                await transaction.RollbackAsync();
                _logger.LogError(ex, "Güzergah tam güncelleme hatası. RouteId: {RouteId}", routeId);
                return MapServiceResult<RouteResponse>.Failure("Güzergah güncellenemedi.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<object>> DeleteStationAsync(int stationId, int? actorUserId = null)
        {
            if (stationId <= 0)
                return MapServiceResult<object>.Failure("Geçerli bir durak kimliği gerekir.", 400);

            var station = await _context.TransportStations.FirstOrDefaultAsync(s => s.Id == stationId);
            if (station == null)
                return MapServiceResult<object>.Failure("Durak bulunamadı.", 404);

            station.IsDeleted = true;
            station.IsActive = false;
            station.ModifiedByUserId = actorUserId;

            var parentRoute = await _context.TransportRoutes.FirstOrDefaultAsync(r => r.Id == station.TransportRouteId);
            if (parentRoute != null)
                parentRoute.ModifiedByUserId = actorUserId;

            var stationName = station.Name;
            var routeLabel = parentRoute?.Name ?? $"#{station.TransportRouteId}";
            var stationGeom = station.Geom;

            await _context.SaveChangesAsync();

            _logger.LogInformation("Ulaşım durağı silindi. StationId: {StationId}", stationId);

            var username = await GetUsernameAsync(actorUserId);
            await TryLogTransportAsync(
                actorUserId,
                $"{username} kullanıcısı '{routeLabel}' güzergahından '{stationName}' durağını sildi",
                routeLabel,
                parentRoute?.Color,
                stationGeom);

            return MapServiceResult<object>.Success(new { message = "Durak silindi." });
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<object>> DeleteRouteAsync(int routeId, int? actorUserId = null)
        {
            if (routeId <= 0)
                return MapServiceResult<object>.Failure("Geçerli bir güzergah kimliği gerekir.", 400);

            var route = await _context.TransportRoutes
                .Include(r => r.Stations)
                .FirstOrDefaultAsync(r => r.Id == routeId && !r.IsDeleted);

            if (route == null)
                return MapServiceResult<object>.Failure("Güzergah bulunamadı.", 404);

            route.IsDeleted = true;
            route.IsActive = false;
            route.ModifiedByUserId = actorUserId;

            foreach (var station in route.Stations.Where(s => !s.IsDeleted))
            {
                station.IsDeleted = true;
                station.IsActive = false;
                station.ModifiedByUserId = actorUserId;
            }

            var routeName = route.Name;
            var routeGeom = route.OsrmRouteGeom;

            await _context.SaveChangesAsync();

            _logger.LogInformation("Ulaşım güzergahı silindi. RouteId: {RouteId}", routeId);

            var username = await GetUsernameAsync(actorUserId);
            await TryLogTransportAsync(
                actorUserId,
                $"{username} kullanıcısı '{routeName}' güzergahını sildi",
                routeName,
                route.Color,
                routeGeom);

            return MapServiceResult<object>.Success(new { message = "Güzergah silindi." });
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<object>> UpdateOsrmRouteAsync(
            int routeId,
            UpdateOsrmRouteRequest request,
            int? actorUserId = null)
        {
            if (request == null)
                return MapServiceResult<object>.Failure("İstek gövdesi boş olamaz.", 400);

            var route = await _context.TransportRoutes
                .FirstOrDefaultAsync(r => r.Id == routeId && !r.IsDeleted);

            if (route == null)
                return MapServiceResult<object>.Failure("Güzergah bulunamadı.", 404);

            LineString? osrmGeom = null;

            if (!string.IsNullOrWhiteSpace(request.RouteWkt))
            {
                try
                {
                    var parsed = _wktReader.Read(request.RouteWkt.Trim());
                    if (parsed is not LineString line || line.IsEmpty)
                        return MapServiceResult<object>.Failure("RouteWkt geçerli bir LineString olmalıdır.", 400);

                    osrmGeom = line;
                    osrmGeom.SRID = 4326;
                }
                catch (ParseException ex)
                {
                    _logger.LogWarning(ex, "OSRM RouteWkt parse hatası. RouteId: {RouteId}", routeId);
                    return MapServiceResult<object>.Failure("Geçersiz OSRM WKT formatı.", 400);
                }
            }
            else if (request.Geometry is { } geometryElement
                     && geometryElement.ValueKind is System.Text.Json.JsonValueKind.Object)
            {
                try
                {
                    var geoJson = geometryElement.GetRawText();
                    var geoJsonReader = new GeoJsonReader();
                    var parsed = geoJsonReader.Read<Geometry>(geoJson);
                    if (parsed is not LineString line || line.IsEmpty)
                        return MapServiceResult<object>.Failure("Geometry geçerli bir LineString olmalıdır.", 400);

                    osrmGeom = line;
                    osrmGeom.SRID = 4326;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "OSRM GeoJSON geometry parse hatası. RouteId: {RouteId}", routeId);
                    return MapServiceResult<object>.Failure("Geçersiz OSRM GeoJSON geometry.", 400);
                }
            }
            else
            {
                return MapServiceResult<object>.Failure("RouteWkt veya Geometry gönderilmelidir.", 400);
            }

            route.OsrmRouteGeom = osrmGeom;
            route.ModifiedByUserId = actorUserId;
            await _context.SaveChangesAsync();

            _logger.LogInformation("OSRM rota geometrisi kaydedildi. RouteId: {RouteId}", routeId);

            var username = await GetUsernameAsync(actorUserId);
            await TryLogTransportAsync(
                actorUserId,
                $"{username} kullanıcısı '{route.Name}' güzergahının OSRM rotasını güncelledi",
                route.Name,
                route.Color,
                osrmGeom);

            return MapServiceResult<object>.Success(new
            {
                message = "OSRM rota geometrisi kaydedildi.",
                routeId,
                osrmRouteWkt = _wktWriter.Write(osrmGeom),
            });
        }

        private async Task<string> GetUsernameAsync(int? userId)
        {
            if (!userId.HasValue || userId.Value <= 0)
                return "Bilinmeyen";

            return await _context.Users
                .AsNoTracking()
                .Where(u => u.Id == userId.Value)
                .Select(u => u.Username)
                .FirstOrDefaultAsync() ?? userId.Value.ToString();
        }

        private async Task TryLogTransportAsync(
            int? actorUserId,
            string actionName,
            string? entityName,
            string? colorCode = null,
            Geometry? geometry = null)
        {
            try
            {
                var username = await GetUsernameAsync(actorUserId);
                var log = SystemLogHelper.CreateActivityLog(
                    actionType: "Transport",
                    actionName: actionName,
                    username: username,
                    entityName: entityName,
                    colorCode: colorCode,
                    geometry: geometry);
                await _adminService.AddSystemLogAsync(log);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Ulaşım işlem logu yazılamadı: {ActionName}", actionName);
            }
        }

        private RouteResponse ToRouteResponse(TransportRoute route) => new()
        {
            Id = route.Id,
            Name = route.Name,
            Color = route.Color,
            RouteWkt = route.OsrmRouteGeom != null ? _wktWriter.Write(route.OsrmRouteGeom) : string.Empty,
            CreatedAt = route.CreatedAt,
            IsActive = route.IsActive,
            Stations = (route.Stations ?? Enumerable.Empty<TransportStation>())
                .Where(s => !s.IsDeleted)
                .OrderBy(s => s.OrderIndex)
                .ThenBy(s => s.Id)
                .Select(ToStationResponse)
                .ToList(),
        };

        private StationResponse ToStationResponse(TransportStation station)
        {
            var point = station.Geom;
            return new StationResponse
            {
                Id = station.Id,
                Name = station.Name,
                TransportRouteId = station.TransportRouteId,
                OrderIndex = station.OrderIndex,
                StationWkt = point != null ? _wktWriter.Write(point) : string.Empty,
                X = point?.X ?? 0,
                Y = point?.Y ?? 0,
            };
        }
    }
}
