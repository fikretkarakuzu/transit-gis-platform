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
    /// Poligon kesişim envanter sayımı ve analiz iş mantığını barındıran somut servis.
    /// Tüm mekansal sorgular ST_Intersects (NetTopologySuite Intersects) kullanır —
    /// sınırda kalan veya kısmen kesişen geometriler de analize dahil edilir.
    /// </summary>
    public class SpatialAnalysisService : ISpatialAnalysisService
    {
        // DbContext constructor injection ile enjekte edilir; her HTTP isteği için ayrı scope'ta çalışır
        private readonly AppDbContext _context;
        private readonly ILogger<SpatialAnalysisService> _logger;

        // WKT yazıcı: envanter listelerinde geometriyi string'e çevirmek için kullanılır
        private readonly WKTWriter _wktWriter = new();
        private readonly WKTReader _wktReader = new();

        public SpatialAnalysisService(AppDbContext context, ILogger<SpatialAnalysisService> logger)
        {
            _context = context;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<PolygonAnalysisResponse>> AnalyzePolygonAsync(int polygonId, int userId)
        {
            var (isValid, error, statusCode) = await ValidateUserAsync(userId);
            if (!isValid)
                return MapServiceResult<PolygonAnalysisResponse>.Failure(error!, statusCode);

            if (polygonId <= 0)
                return MapServiceResult<PolygonAnalysisResponse>.Failure("Geçerli bir poligon Id'si gönderilmelidir.", 400);

            try
            {
                // Yalnızca ilgili kullanıcıya ait aktif poligonu getir (yetkisiz erişimi engelle)
                var polygon = await _context.Polygons
                    .FirstOrDefaultAsync(p => p.Id == polygonId && p.UserId == userId && !p.IsDeleted);

                if (polygon == null || polygon.Geom == null)
                    return MapServiceResult<PolygonAnalysisResponse>.Failure("Poligon bulunamadı.", 404);

                var (pointCount, lineCount, polygonCount, poiCount) =
                    await CountInventoryInPolygonAsync(polygon.Geom, userId, polygonId);

                _logger.LogInformation(
                    "Poligon analizi tamamlandı. PolygonId: {PolygonId}, Points: {Points}, Lines: {Lines}, Polygons: {Polygons}, Pois: {Pois}",
                    polygonId, pointCount, lineCount, polygonCount, poiCount);

                return MapServiceResult<PolygonAnalysisResponse>.Success(new PolygonAnalysisResponse
                {
                    Id = polygon.Id,
                    Name = string.IsNullOrWhiteSpace(polygon.Name) ? "-" : polygon.Name,
                    Color = string.IsNullOrWhiteSpace(polygon.Color) ? "#3388ff" : polygon.Color,
                    EncounteredPointCount = pointCount,
                    EncounteredLineCount = lineCount,
                    EncounteredPolygonCount = polygonCount,
                    EncounteredPoiCount = poiCount,
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Poligon analizi sırasında hata. PolygonId: {PolygonId}", polygonId);
                return MapServiceResult<PolygonAnalysisResponse>.Failure("Analiz sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPointsInsidePolygonAsync(
            int polygonId, int userId, string? sessionId = null)
        {
            var polygonResult = await GetUserPolygonGeometryAsync(polygonId, userId);
            if (!polygonResult.IsSuccess)
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure(polygonResult.ErrorMessage!, polygonResult.StatusCode);

            try
            {
                var polygonGeom = polygonResult.Data!;

                // PostGIS ST_Intersects: nokta analiz poligonunun içinde veya sınırında mı?
                var points = await _context.Points
                    .Where(p => p.UserId == userId && !p.IsDeleted && p.Geom != null)
                    .Where(p => polygonGeom.Intersects(p.Geom))
                    .ToListAsync();

                // Popup'tan haritaya çağrılan envanterleri aktif oturuma bağla — F5 sonrası get-active-drawings ile yüklenir
                await AttachInventoryToSessionAsync(points, sessionId);

                return MapServiceResult<InventoryInsidePolygonResponse>.Success(
                    BuildInventoryResponse(points, p => ToActiveItem(p.Id, "Point", p.Name, p.Color, p.Geom!)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Poligon içi noktalar getirilirken hata. PolygonId: {PolygonId}", polygonId);
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure("Noktalar getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<InventoryInsidePolygonResponse>> GetLinesInsidePolygonAsync(
            int polygonId, int userId, string? sessionId = null)
        {
            var polygonResult = await GetUserPolygonGeometryAsync(polygonId, userId);
            if (!polygonResult.IsSuccess)
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure(polygonResult.ErrorMessage!, polygonResult.StatusCode);

            try
            {
                var polygonGeom = polygonResult.Data!;

                // PostGIS ST_Intersects: çizgi analiz poligonuyla kesişiyor mu?
                var lines = await _context.Lines
                    .Where(l => l.UserId == userId && !l.IsDeleted && l.Geom != null)
                    .Where(l => polygonGeom.Intersects(l.Geom))
                    .ToListAsync();

                await AttachInventoryToSessionAsync(lines, sessionId);

                return MapServiceResult<InventoryInsidePolygonResponse>.Success(
                    BuildInventoryResponse(lines, l => ToActiveItem(l.Id, "LineString", l.Name, l.Color, l.Geom!)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Poligon içi çizgiler getirilirken hata. PolygonId: {PolygonId}", polygonId);
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure("Çizgiler getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPolygonsInsidePolygonAsync(
            int polygonId, int userId, string? sessionId = null)
        {
            var polygonResult = await GetUserPolygonGeometryAsync(polygonId, userId);
            if (!polygonResult.IsSuccess)
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure(polygonResult.ErrorMessage!, polygonResult.StatusCode);

            try
            {
                var polygonGeom = polygonResult.Data!;

                // PostGIS ST_Intersects: poligon analiz bölgesiyle örtüşüyor veya sınırına değiyor mu?
                var polygons = await _context.Polygons
                    .Where(p => p.UserId == userId && !p.IsDeleted && p.Geom != null && p.Id != polygonId)
                    .Where(p => polygonGeom.Intersects(p.Geom))
                    .ToListAsync();

                await AttachInventoryToSessionAsync(polygons, sessionId);

                return MapServiceResult<InventoryInsidePolygonResponse>.Success(
                    BuildInventoryResponse(polygons, p => ToActiveItem(p.Id, "Polygon", p.Name, p.Color, p.Geom!)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Poligon içi poligonlar getirilirken hata. PolygonId: {PolygonId}", polygonId);
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure("Poligonlar getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>
        /// Kayıtlı analiz poligonu ile kesişen envanter sayılarını döner.
        /// ST_Contains yerine ST_Intersects kullanılır; sınırda kalan nokta/çizgi/poligonlar dahil edilir.
        /// </remarks>
        public async Task<(int PointCount, int LineCount, int PolygonCount, int PoiCount)> CountInventoryInPolygonAsync(
            Geometry polygonGeom, int userId, int currentPolygonId)
        {
            var pointCount = await _context.Points
                .Where(p => p.UserId == userId && !p.IsDeleted && p.Geom != null)
                .CountAsync(p => polygonGeom.Intersects(p.Geom));

            var lineCount = await _context.Lines
                .Where(l => l.UserId == userId && !l.IsDeleted && l.Geom != null)
                .CountAsync(l => polygonGeom.Intersects(l.Geom));

            var polygonCount = await _context.Polygons
                .Where(p => p.UserId == userId && !p.IsDeleted && p.Geom != null && p.Id != currentPolygonId)
                .CountAsync(p => polygonGeom.Intersects(p.Geom));

            // POI'ler sistem geneli envanter — kullanıcı filtresi yok
            var poiCount = await _context.Pois
                .Where(p => p.IsActive && !p.IsDeleted && p.Geom != null)
                .CountAsync(p => polygonGeom.Intersects(p.Geom));

            return (pointCount, lineCount, polygonCount, poiCount);
        }

        /// <inheritdoc />
        /// <remarks>
        /// Geçici analiz poligonu veritabanında kayıtlı değildir; Frontend EPSG:4326 WKT gönderir.
        /// WKTReader ile parse edilir, ardından PostGIS ST_Intersects eşdeğeri olan
        /// NetTopologySuite Intersects() ile kullanıcının aktif envanter sayıları hesaplanır.
        /// Kayıtlı poligon analizinden farklı olarak currentPolygonId hariç tutma gerekmez.
        /// </remarks>
        public async Task<MapServiceResult<PolygonAnalysisResponse>> AnalyzeTemporaryWktAsync(WktAnalysisRequest request)
        {
            var parseResult = await ParseWktRequestAsync(request);
            if (!parseResult.IsSuccess)
                return MapServiceResult<PolygonAnalysisResponse>.Failure(parseResult.ErrorMessage!, parseResult.StatusCode);

            try
            {
                var wktGeom = parseResult.Data!;

                // PostGIS: ST_Intersects(wkt_geom, geom) — geçici bölge ile kesişen envanter sayıları
                var (pointCount, lineCount, polygonCount, poiCount) = await CountInventoryByWktAsync(wktGeom, request.UserId);

                return MapServiceResult<PolygonAnalysisResponse>.Success(new PolygonAnalysisResponse
                {
                    Id = 0,
                    Name = "Geçici Analiz Bölgesi",
                    Color = "#3388ff",
                    EncounteredPointCount = pointCount,
                    EncounteredLineCount = lineCount,
                    EncounteredPolygonCount = polygonCount,
                    EncounteredPoiCount = poiCount,
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Geçici WKT analizi sırasında hata oluştu.");
                return MapServiceResult<PolygonAnalysisResponse>.Failure("Analiz sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>
        /// Ham WKT poligonu ile kesişen noktaları getirir.
        /// SessionId doluysa dönen kayıtlar aktif oturuma bağlanır (F5 sonrası haritada kalır).
        /// </remarks>
        public async Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPointsByWktAsync(WktAnalysisRequest request)
        {
            var parseResult = await ParseWktRequestAsync(request);
            if (!parseResult.IsSuccess)
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure(parseResult.ErrorMessage!, parseResult.StatusCode);

            try
            {
                var wktGeom = parseResult.Data!;

                // PostGIS ST_Intersects: analiz bölgesi geometrisi ile nokta geometrisi kesişiyor mu?
                var points = await _context.Points
                    .Where(p => p.UserId == request.UserId && !p.IsDeleted && p.Geom != null)
                    .Where(p => wktGeom.Intersects(p.Geom))
                    .ToListAsync();

                await AttachInventoryToSessionAsync(points, request.SessionId);

                return MapServiceResult<InventoryInsidePolygonResponse>.Success(
                    BuildInventoryResponse(points, p => ToActiveItem(p.Id, "Point", p.Name, p.Color, p.Geom!)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "WKT ile noktalar getirilirken hata oluştu.");
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure("Noktalar getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>Ham WKT ile kesişen çizgileri getirir; SessionId ile oturuma bağlanabilir.</remarks>
        public async Task<MapServiceResult<InventoryInsidePolygonResponse>> GetLinesByWktAsync(WktAnalysisRequest request)
        {
            var parseResult = await ParseWktRequestAsync(request);
            if (!parseResult.IsSuccess)
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure(parseResult.ErrorMessage!, parseResult.StatusCode);

            try
            {
                var wktGeom = parseResult.Data!;

                // PostGIS ST_Intersects: çizgi analiz bölgesinin içinden geçiyor veya kenarına değiyor mu?
                var lines = await _context.Lines
                    .Where(l => l.UserId == request.UserId && !l.IsDeleted && l.Geom != null)
                    .Where(l => wktGeom.Intersects(l.Geom))
                    .ToListAsync();

                await AttachInventoryToSessionAsync(lines, request.SessionId);

                return MapServiceResult<InventoryInsidePolygonResponse>.Success(
                    BuildInventoryResponse(lines, l => ToActiveItem(l.Id, "LineString", l.Name, l.Color, l.Geom!)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "WKT ile çizgiler getirilirken hata oluştu.");
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure("Çizgiler getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>
        /// Ham WKT ile kesişen poligonları getirir.
        /// Geçici WKT DB'de olmadığı için kendi kendini veya diğer analiz poligonlarını sayma riski yoktur.
        /// </remarks>
        public async Task<MapServiceResult<InventoryInsidePolygonResponse>> GetPolygonsByWktAsync(WktAnalysisRequest request)
        {
            var parseResult = await ParseWktRequestAsync(request);
            if (!parseResult.IsSuccess)
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure(parseResult.ErrorMessage!, parseResult.StatusCode);

            try
            {
                var wktGeom = parseResult.Data!;
                // Geçici WKT DB'de olmadığı için kendini sayma riski yoktur — tüm kesişen poligonlar dahil
                var polygons = await _context.Polygons
                    .Where(p => p.UserId == request.UserId && !p.IsDeleted && p.Geom != null)
                    .Where(p => wktGeom.Intersects(p.Geom))
                    .ToListAsync();

                await AttachInventoryToSessionAsync(polygons, request.SessionId);

                return MapServiceResult<InventoryInsidePolygonResponse>.Success(
                    BuildInventoryResponse(polygons, p => ToActiveItem(p.Id, "Polygon", p.Name, p.Color, p.Geom!)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "WKT ile poligonlar getirilirken hata oluştu.");
                return MapServiceResult<InventoryInsidePolygonResponse>.Failure("Poligonlar getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>
        /// FeatureEditModal için detaylı kesişim analizi.
        /// ST_Intersects ile kesişen tüm envanter kayıtları isim/tür listesi olarak döner;
        /// ExcludeDrawingId ile sorgulanan geometrinin kendisi sayılmaz (poligon kendini sayma bug'u).
        /// </remarks>
        public async Task<MapServiceResult<GeometryIntersectionAnalysisResponse>> AnalyzeGeometryIntersectionsAsync(
            GeometryIntersectionAnalysisRequest request)
        {
            var wktRequest = new WktAnalysisRequest
            {
                WktString = request.WktString,
                UserId = request.UserId,
            };

            var parseResult = await ParseWktRequestAsync(wktRequest);
            if (!parseResult.IsSuccess)
                return MapServiceResult<GeometryIntersectionAnalysisResponse>.Failure(
                    parseResult.ErrorMessage!, parseResult.StatusCode);

            try
            {
                var wktGeom = parseResult.Data!;
                var items = new List<IntersectionEncounterItemDto>();

                // Noktalar — kaynak nesne Point ise aynı Id hariç tutulur
                var points = await _context.Points
                    .AsNoTracking()
                    .Where(p => p.UserId == request.UserId && !p.IsDeleted && p.Geom != null)
                    .Where(p => wktGeom.Intersects(p.Geom))
                    .ToListAsync();

                foreach (var point in points)
                {
                    if (IsExcludedFromIntersection(point.Id, "Point", request))
                        continue;

                    items.Add(new IntersectionEncounterItemDto
                    {
                        Name = string.IsNullOrWhiteSpace(point.Name) ? "-" : point.Name.Trim(),
                        Type = "Point",
                    });
                }

                // Çizgiler — kaynak nesne LineString ise aynı Id hariç tutulur
                var lines = await _context.Lines
                    .AsNoTracking()
                    .Where(l => l.UserId == request.UserId && !l.IsDeleted && l.Geom != null)
                    .Where(l => wktGeom.Intersects(l.Geom))
                    .ToListAsync();

                foreach (var line in lines)
                {
                    if (IsExcludedFromIntersection(line.Id, "LineString", request))
                        continue;

                    items.Add(new IntersectionEncounterItemDto
                    {
                        Name = string.IsNullOrWhiteSpace(line.Name) ? "-" : line.Name.Trim(),
                        Type = "LineString",
                    });
                }

                // Poligonlar — kaynak nesne Polygon ise aynı Id hariç tutulur
                var polygons = await _context.Polygons
                    .AsNoTracking()
                    .Where(p => p.UserId == request.UserId && !p.IsDeleted && p.Geom != null)
                    .Where(p => wktGeom.Intersects(p.Geom))
                    .ToListAsync();

                foreach (var polygon in polygons)
                {
                    if (IsExcludedFromIntersection(polygon.Id, "Polygon", request))
                        continue;

                    items.Add(new IntersectionEncounterItemDto
                    {
                        Name = string.IsNullOrWhiteSpace(polygon.Name) ? "-" : polygon.Name.Trim(),
                        Type = "Polygon",
                    });
                }

                // POI'ler — sistem geneli; Exclude yalnızca Poi tipinde uygulanır
                var pois = await _context.Pois
                    .AsNoTracking()
                    .Where(p => p.IsActive && !p.IsDeleted && p.Geom != null)
                    .Where(p => wktGeom.Intersects(p.Geom))
                    .ToListAsync();

                foreach (var poi in pois)
                {
                    if (IsExcludedFromIntersection(poi.Id, "Poi", request))
                        continue;

                    items.Add(new IntersectionEncounterItemDto
                    {
                        Name = string.IsNullOrWhiteSpace(poi.Name) ? "-" : poi.Name.Trim(),
                        Type = "Poi",
                    });
                }

                var orderedItems = items
                    .OrderBy(i => i.Type)
                    .ThenBy(i => i.Name, StringComparer.OrdinalIgnoreCase)
                    .ToList();

                return MapServiceResult<GeometryIntersectionAnalysisResponse>.Success(
                    new GeometryIntersectionAnalysisResponse
                    {
                        EncounteredPointCount = orderedItems.Count(i => i.Type == "Point"),
                        EncounteredLineCount = orderedItems.Count(i => i.Type == "LineString"),
                        EncounteredPolygonCount = orderedItems.Count(i => i.Type == "Polygon"),
                        EncounteredPoiCount = orderedItems.Count(i => i.Type == "Poi"),
                        Items = orderedItems,
                    });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Detaylı geometri kesişim analizi sırasında hata. UserId: {UserId}", request.UserId);
                return MapServiceResult<GeometryIntersectionAnalysisResponse>.Failure(
                    "Kesişim analizi yapılamadı.", 500);
            }
        }

        // --- Yardımcı özel metotlar ---

        /// <summary>Geçici WKT poligonu ile kullanıcı envanterindeki kesişim sayılarını hesaplar.</summary>
        /// <remarks>
        /// Üç ayrı COUNT sorgusu: point_datas, line_datas, polygon_datas tablolarında
        /// UserId + IsDeleted filtresi sonrası wktGeom.Intersects(Geom) koşulu uygulanır.
        /// </remarks>
        private async Task<(int PointCount, int LineCount, int PolygonCount, int PoiCount)> CountInventoryByWktAsync(
            Geometry wktGeom, int userId)
        {
            // Noktalar: analiz bölgesi içinde veya sınırında mı?
            var pointCount = await _context.Points
                .Where(p => p.UserId == userId && !p.IsDeleted && p.Geom != null)
                .CountAsync(p => wktGeom.Intersects(p.Geom));

            // Çizgiler: analiz bölgesiyle kesişiyor mu?
            var lineCount = await _context.Lines
                .Where(l => l.UserId == userId && !l.IsDeleted && l.Geom != null)
                .CountAsync(l => wktGeom.Intersects(l.Geom));

            // Poligonlar: geçici WKT DB'de olmadığından Id hariç tutma gerekmez
            var polygonCount = await _context.Polygons
                .Where(p => p.UserId == userId && !p.IsDeleted && p.Geom != null)
                .CountAsync(p => wktGeom.Intersects(p.Geom));

            var poiCount = await _context.Pois
                .Where(p => p.IsActive && !p.IsDeleted && p.Geom != null)
                .CountAsync(p => wktGeom.Intersects(p.Geom));

            return (pointCount, lineCount, polygonCount, poiCount);
        }

        /// <summary>WKT analiz isteğini doğrular ve NetTopologySuite Geometry nesnesine çevirir.</summary>
        /// <remarks>Frontend EPSG:4326 WKT gönderir; SRID 4326 olarak atanır.</remarks>
        private async Task<MapServiceResult<Geometry>> ParseWktRequestAsync(WktAnalysisRequest request)
        {
            var (isValid, error, statusCode) = await ValidateUserAsync(request.UserId);
            if (!isValid)
                return MapServiceResult<Geometry>.Failure(error!, statusCode);

            if (string.IsNullOrWhiteSpace(request.WktString))
                return MapServiceResult<Geometry>.Failure("WKT verisi boş olamaz.", 400);

            try
            {
                var geometry = _wktReader.Read(request.WktString);
                geometry.SRID = 4326;
                return MapServiceResult<Geometry>.Success(geometry);
            }
            catch (ParseException ex)
            {
                _logger.LogError(ex, "WKT parse hatası. WktString: {Wkt}", request.WktString);
                return MapServiceResult<Geometry>.Failure("Geçersiz WKT formatı.", 400);
            }
        }

        private async Task<bool> UserExistsAsync(int userId) =>
            await _context.Users.AnyAsync(u => u.Id == userId);

        private async Task<(bool IsValid, string? Error, int StatusCode)> ValidateUserAsync(int userId)
        {
            if (userId <= 0)
                return (false, "Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (!await UserExistsAsync(userId))
                return (false, "Belirtilen kullanıcı bulunamadı.", 404);

            return (true, null, 200);
        }

        private async Task<MapServiceResult<Geometry>> GetUserPolygonGeometryAsync(int polygonId, int userId)
        {
            var (isValid, error, statusCode) = await ValidateUserAsync(userId);
            if (!isValid)
                return MapServiceResult<Geometry>.Failure(error!, statusCode);

            if (polygonId <= 0)
                return MapServiceResult<Geometry>.Failure("Geçerli bir poligon Id'si gönderilmelidir.", 400);

            var polygon = await _context.Polygons
                .FirstOrDefaultAsync(p => p.Id == polygonId && p.UserId == userId && !p.IsDeleted);

            if (polygon?.Geom == null)
                return MapServiceResult<Geometry>.Failure("Poligon bulunamadı.", 404);

            return MapServiceResult<Geometry>.Success(polygon.Geom);
        }

        private static InventoryInsidePolygonResponse BuildInventoryResponse<T>(
            IEnumerable<T> entities,
            Func<T, ActiveDrawingItemDto> selector) =>
            new()
            {
                Drawings = entities.Select(selector).ToList()
            };

        /// <summary>
        /// Poligon popup'ından haritaya eklenen envanter kayıtlarının SessionId alanını günceller.
        /// </summary>
        private async Task AttachInventoryToSessionAsync<T>(IEnumerable<T> entities, string? sessionId) where T : class
        {
            if (string.IsNullOrWhiteSpace(sessionId)) return;

            var now = DateTime.UtcNow;
            var attached = false;

            foreach (var entity in entities)
            {
                switch (entity)
                {
                    case PointData point:
                        point.SessionId = sessionId;
                        point.ModifiedDate = now;
                        attached = true;
                        break;
                    case LineData line:
                        line.SessionId = sessionId;
                        line.ModifiedDate = now;
                        attached = true;
                        break;
                    case PolygonData polygon:
                        polygon.SessionId = sessionId;
                        polygon.ModifiedDate = now;
                        attached = true;
                        break;
                }
            }

            if (attached)
                await _context.SaveChangesAsync();
        }

        private ActiveDrawingItemDto ToActiveItem(int id, string geometryType, string name, string color, Geometry geom) =>
            new()
            {
                Id = id,
                GeometryType = geometryType,
                Name = string.IsNullOrWhiteSpace(name) ? "-" : name,
                Color = string.IsNullOrWhiteSpace(color) ? "#3388ff" : color,
                Wkt = _wktWriter.Write(geom)
            };

        /// <summary>
        /// Kesişim analizinde kaynak geometrinin kendisinin sonuçlara karışmasını engeller.
        /// </summary>
        private static bool IsExcludedFromIntersection(
            int entityId, string entityGeometryType, GeometryIntersectionAnalysisRequest request)
        {
            if (request.ExcludeDrawingId <= 0 || string.IsNullOrWhiteSpace(request.ExcludeGeometryType))
                return false;

            return entityId == request.ExcludeDrawingId
                && string.Equals(
                    NormalizeGeometryTypeForExclude(entityGeometryType),
                    NormalizeGeometryTypeForExclude(request.ExcludeGeometryType),
                    StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>İstemci "Line" gönderebilir; veritabanı DTO'ları "LineString" kullanır.</summary>
        private static string NormalizeGeometryTypeForExclude(string geometryType)
        {
            if (geometryType.Equals("Line", StringComparison.OrdinalIgnoreCase))
                return "LineString";

            return geometryType;
        }
    }
}
