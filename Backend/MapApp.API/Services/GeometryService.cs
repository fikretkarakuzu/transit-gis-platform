using MapApp.API.Constants;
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
    /// Geometri çizimlerinin CRUD ve oturum yönetimi iş mantığını barındıran somut servis.
    /// Mekansal analiz işlemleri ISpatialAnalysisService'e delegasyon yapılır;
    /// böylece her sınıf yalnızca kendi sorumluluk alanına odaklanır (Single Responsibility).
    /// </summary>
    public class GeometryService : IGeometryService
    {
        // Veritabanı erişimi constructor injection ile sağlanır (Dependency Inversion)
        private readonly AppDbContext _context;
        private readonly ISpatialAnalysisService _spatialAnalysisService;
        private readonly IAdminService _adminService;
        private readonly IGeoServerWfsService _geoServerWfsService;
        private readonly ILogger<GeometryService> _logger;

        // WKT okuma/yazma nesneleri thread-safe olduğu için servis ömrü boyunca tek instance kullanılır
        private readonly WKTReader _wktReader = new();
        private readonly WKTWriter _wktWriter = new();

        public GeometryService(
            AppDbContext context,
            ISpatialAnalysisService spatialAnalysisService,
            IAdminService adminService,
            IGeoServerWfsService geoServerWfsService,
            ILogger<GeometryService> logger)
        {
            _context = context;
            _spatialAnalysisService = spatialAnalysisService;
            _adminService = adminService;
            _geoServerWfsService = geoServerWfsService;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<SaveGeometryResponse>> SaveGeometryAsync(GeometrySaveRequest request)
        {
            // --- Girdi doğrulaması (iş kuralı) ---
            if (string.IsNullOrWhiteSpace(request.Wkt))
                return MapServiceResult<SaveGeometryResponse>.Failure("WKT verisi boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.Type))
                return MapServiceResult<SaveGeometryResponse>.Failure("Geometri tipi boş olamaz.", 400);

            if (request.UserId <= 0)
                return MapServiceResult<SaveGeometryResponse>.Failure("Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.SessionId))
                return MapServiceResult<SaveGeometryResponse>.Failure("Geçerli bir oturum Id'si gönderilmelidir.", 400);

            if (!await UserExistsAsync(request.UserId))
                return MapServiceResult<SaveGeometryResponse>.Failure("Belirtilen kullanıcı bulunamadı.", 400);

            // Yetki kontrolü — geometri tipine göre gerekli permission zorunludur
            var permissionDenied = await CheckGeometryPermissionAsync<SaveGeometryResponse>(request.UserId, request.Type);
            if (permissionDenied != null)
                return permissionDenied;

            try
            {
                var geometry = _wktReader.Read(request.Wkt);
                geometry.SRID = 4326;

                var now = DateTime.UtcNow;
                var name = string.IsNullOrWhiteSpace(request.Name) ? "-" : request.Name.Trim();
                var color = string.IsNullOrWhiteSpace(request.Color) ? "#3388ff" : request.Color.Trim();

                int encounteredPointCount = 0;
                int encounteredLineCount = 0;
                int encounteredPolygonCount = 0;
                int encounteredPoiCount = 0;
                int? savedId = null;
                PointData? savedPointEntity = null;
                LineData? savedLineEntity = null;
                PolygonData? savedPolygonEntity = null;

                switch (request.Type)
                {
                    case "Point":
                        savedPointEntity = new PointData
                        {
                            Geom = geometry,
                            UserId = request.UserId,
                            SessionId = request.SessionId,
                            Name = name,
                            Color = color,
                            IsActive = true,
                            CreatedAt = now,
                            ModifiedDate = now
                        };
                        _context.Points.Add(savedPointEntity);
                        break;

                    case "LineString":
                        savedLineEntity = new LineData
                        {
                            Geom = geometry,
                            UserId = request.UserId,
                            SessionId = request.SessionId,
                            Name = name,
                            Color = color,
                            IsActive = true,
                            CreatedAt = now,
                            ModifiedDate = now
                        };
                        _context.Lines.Add(savedLineEntity);
                        break;

                    case "Polygon":
                        savedPolygonEntity = new PolygonData
                        {
                            Geom = geometry,
                            UserId = request.UserId,
                            SessionId = request.SessionId,
                            Name = name,
                            Color = color,
                            IsActive = true,
                            CreatedAt = now,
                            ModifiedDate = now
                        };
                        _context.Polygons.Add(savedPolygonEntity);
                        break;

                    default:
                        return MapServiceResult<SaveGeometryResponse>.Failure(
                            $"Desteklenmeyen geometri tipi: {request.Type}", 400);
                }

                await _context.SaveChangesAsync();

                // Kayıt sonrası Id — frontend'in harita feature'ına drawingId yazabilmesi için tüm tiplerde döndürülür
                savedId = request.Type switch
                {
                    "Point" => savedPointEntity?.Id,
                    "LineString" => savedLineEntity?.Id,
                    "Polygon" => savedPolygonEntity?.Id,
                    _ => null
                };

                await TryLogGeometryOperationAsync(
                    "Çizim Oluşturuldu",
                    request.Type,
                    request.UserId,
                    name,
                    color,
                    geometry);

                // Poligon kaydında mekansal analiz: alan içindeki envanter sayımı SpatialAnalysisService'e devredilir
                if (request.Type == "Polygon" && savedPolygonEntity != null)
                {
                    (encounteredPointCount, encounteredLineCount, encounteredPolygonCount, encounteredPoiCount) =
                        await _spatialAnalysisService.CountInventoryInPolygonAsync(
                            savedPolygonEntity.Geom, request.UserId, savedPolygonEntity.Id);
                }

                _logger.LogInformation(
                    "Geometri kaydedildi. Tip: {Type}, UserId: {UserId}, SessionId: {SessionId}",
                    request.Type, request.UserId, request.SessionId);

                return MapServiceResult<SaveGeometryResponse>.Success(new SaveGeometryResponse
                {
                    Message = "Kayıt başarılı",
                    Type = request.Type,
                    Name = name,
                    SavedId = savedId,
                    EncounteredPointCount = encounteredPointCount,
                    EncounteredLineCount = encounteredLineCount,
                    EncounteredPolygonCount = encounteredPolygonCount,
                    EncounteredPoiCount = encounteredPoiCount,
                });
            }
            catch (ParseException ex)
            {
                _logger.LogError(ex, "WKT parse hatası. WKT: {Wkt}", request.Wkt);
                return MapServiceResult<SaveGeometryResponse>.Failure("Geçersiz WKT formatı.", 400);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Geometri kaydedilirken hata oluştu.");
                return MapServiceResult<SaveGeometryResponse>.Failure("Kayıt sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>
        /// Name ve Color her zaman güncellenir. WktString dolu ise Geom alanı da WKTReader ile parse edilip yazılır.
        /// ModifiedDate ve ModifiedUserId her başarılı güncellemede set edilir.
        /// </remarks>
        public async Task<MapServiceResult<SaveGeometryResponse>> UpdateGeometryAsync(int id, GeometryUpdateRequest request)
        {
            if (id <= 0)
                return MapServiceResult<SaveGeometryResponse>.Failure("Geçerli bir çizim Id'si gönderilmelidir.", 400);

            if (request.UserId <= 0)
                return MapServiceResult<SaveGeometryResponse>.Failure("Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.GeometryType))
                return MapServiceResult<SaveGeometryResponse>.Failure("Geometri tipi boş olamaz.", 400);

            if (!await UserExistsAsync(request.UserId))
                return MapServiceResult<SaveGeometryResponse>.Failure("Belirtilen kullanıcı bulunamadı.", 404);

            var permissionDenied = await CheckGeometryPermissionAsync<SaveGeometryResponse>(request.UserId, request.GeometryType);
            if (permissionDenied != null)
                return permissionDenied;

            try
            {
                var now = DateTime.UtcNow;
                var name = string.IsNullOrWhiteSpace(request.Name) ? "-" : request.Name.Trim();
                var color = string.IsNullOrWhiteSpace(request.Color) ? "#3388ff" : request.Color.Trim();
                var updated = false;
                Geometry? logGeometry = null;

                // ModifiedUserId gönderilmediyse kayıt sahibi UserId kullanılır
                var modifiedByUserId = request.ModifiedUserId > 0 ? request.ModifiedUserId : request.UserId;

                // WktString gönderildiyse geometriyi parse et; boşsa yalnızca öznitelik alanları güncellenir
                Geometry? parsedGeometry = null;
                if (!string.IsNullOrWhiteSpace(request.WktString))
                {
                    parsedGeometry = _wktReader.Read(request.WktString);
                    parsedGeometry.SRID = 4326;
                }

                switch (request.GeometryType)
                {
                    case "Point":
                        // EF Core sorgusu: point_datas tablosunda Id + UserId + IsDeleted=false ile tek kayıt aranır.
                        // Bu filtre, başka kullanıcının çiziminin güncellenmesini engeller (soft-delete kayıtlar hariç tutulur).
                        var point = await _context.Points
                            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == request.UserId && !p.IsDeleted);
                        if (point != null)
                        {
                            point.Name = name;
                            point.Color = color;
                            // WktString gönderildiyse sürükle-bırak konum güncellemesi: Geom sütunu yeni WKT ile yazılır
                            if (parsedGeometry != null)
                                point.Geom = parsedGeometry;
                            // Audit alanları: son değişiklik zamanı ve değişikliği yapan kullanıcı Id'si
                            point.ModifiedDate = now;
                            point.ModifiedUserId = modifiedByUserId;
                            updated = true;
                            logGeometry = parsedGeometry ?? point.Geom;
                        }
                        break;

                    case "LineString":
                        // EF Core sorgusu: line_datas tablosunda aynı sahiplik ve soft-delete filtresi uygulanır
                        var line = await _context.Lines
                            .FirstOrDefaultAsync(l => l.Id == id && l.UserId == request.UserId && !l.IsDeleted);
                        if (line != null)
                        {
                            line.Name = name;
                            line.Color = color;
                            if (parsedGeometry != null)
                                line.Geom = parsedGeometry;
                            line.ModifiedDate = now;
                            line.ModifiedUserId = modifiedByUserId;
                            updated = true;
                            logGeometry = parsedGeometry ?? line.Geom;
                        }
                        break;

                    case "Polygon":
                        // EF Core sorgusu: polygon_datas tablosunda aynı sahiplik ve soft-delete filtresi uygulanır
                        var polygon = await _context.Polygons
                            .FirstOrDefaultAsync(p => p.Id == id && p.UserId == request.UserId && !p.IsDeleted);
                        if (polygon != null)
                        {
                            polygon.Name = name;
                            polygon.Color = color;
                            if (parsedGeometry != null)
                                polygon.Geom = parsedGeometry;
                            polygon.ModifiedDate = now;
                            polygon.ModifiedUserId = modifiedByUserId;
                            updated = true;
                            logGeometry = parsedGeometry ?? polygon.Geom;
                        }
                        break;

                    default:
                        return MapServiceResult<SaveGeometryResponse>.Failure(
                            $"Desteklenmeyen geometri tipi: {request.GeometryType}", 400);
                }

                if (!updated)
                    return MapServiceResult<SaveGeometryResponse>.Failure("Çizim bulunamadı.", 404);

                // EF Core: değişen entity'ler (Name, Color, Geom, modified_date, modified_user_id) tek transaction ile PostgreSQL'e yazılır
                await _context.SaveChangesAsync();

                await TryLogGeometryOperationAsync(
                    "Çizim Değiştirildi",
                    request.GeometryType,
                    request.UserId,
                    name,
                    color,
                    logGeometry);

                _logger.LogInformation(
                    "Çizim güncellendi. Tip: {Type}, Id: {Id}, UserId: {UserId}, ModifiedUserId: {ModifiedUserId}, GeomGüncellendi: {GeomUpdated}",
                    request.GeometryType, id, request.UserId, modifiedByUserId, parsedGeometry != null);

                return MapServiceResult<SaveGeometryResponse>.Success(new SaveGeometryResponse
                {
                    Message = "Güncelleme başarılı",
                    Type = request.GeometryType,
                    Name = name,
                    SavedId = id
                });
            }
            catch (ParseException ex)
            {
                _logger.LogError(ex, "WKT parse hatası. WktString: {Wkt}", request.WktString);
                return MapServiceResult<SaveGeometryResponse>.Failure("Geçersiz WKT formatı.", 400);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Çizim güncellenirken hata oluştu. Id: {Id}", id);
                return MapServiceResult<SaveGeometryResponse>.Failure("Güncelleme sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<ClearSessionResponse>> ClearSessionAsync(SessionClearRequest request)
        {
            if (request.UserId <= 0)
                return MapServiceResult<ClearSessionResponse>.Failure("Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.SessionId))
                return MapServiceResult<ClearSessionResponse>.Failure("Geçerli bir oturum Id'si gönderilmelidir.", 400);

            if (!await UserExistsAsync(request.UserId))
                return MapServiceResult<ClearSessionResponse>.Failure("Belirtilen kullanıcı bulunamadı.", 404);

            try
            {
                var now = DateTime.UtcNow;

                var points = await _context.Points
                    .Where(p => p.UserId == request.UserId && p.SessionId == request.SessionId && !p.IsDeleted)
                    .ToListAsync();

                var lines = await _context.Lines
                    .Where(l => l.UserId == request.UserId && l.SessionId == request.SessionId && !l.IsDeleted)
                    .ToListAsync();

                var polygons = await _context.Polygons
                    .Where(p => p.UserId == request.UserId && p.SessionId == request.SessionId && !p.IsDeleted)
                    .ToListAsync();

                SoftDeleteEntities(points, now);
                SoftDeleteEntities(lines, now);
                SoftDeleteEntities(polygons, now);

                await _context.SaveChangesAsync();

                var deletedCount = points.Count + lines.Count + polygons.Count;

                _logger.LogInformation(
                    "Oturum çizimleri silindi. UserId: {UserId}, SessionId: {SessionId}, Count: {Count}",
                    request.UserId, request.SessionId, deletedCount);

                return MapServiceResult<ClearSessionResponse>.Success(new ClearSessionResponse
                {
                    Message = "Oturum çizimleri silindi",
                    DeletedCount = deletedCount
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Oturum çizimleri silinirken hata oluştu.");
                return MapServiceResult<ClearSessionResponse>.Failure("Silme sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<ActiveDrawingsResponse>> GetActiveDrawingsAsync(int userId, string sessionId)
        {
            var (isValid, error, statusCode) = await ValidateUserAsync(userId);
            if (!isValid)
                return MapServiceResult<ActiveDrawingsResponse>.Failure(error!, statusCode);

            if (string.IsNullOrWhiteSpace(sessionId))
                return MapServiceResult<ActiveDrawingsResponse>.Failure("Geçerli bir oturum Id'si gönderilmelidir.", 400);

            try
            {
                var data = await BuildActiveDrawingsResponseAsync(userId, sessionId);
                return MapServiceResult<ActiveDrawingsResponse>.Success(data);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Aktif çizimler getirilirken hata. UserId: {UserId}", userId);
                return MapServiceResult<ActiveDrawingsResponse>.Failure("Çizimler getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<DrawingsWktResponse>> GetUserDrawingsAsync(int userId)
        {
            var (isValid, error, statusCode) = await ValidateUserAsync(userId);
            if (!isValid)
                return MapServiceResult<DrawingsWktResponse>.Failure(error!, statusCode);

            try
            {
                var data = await BuildWktResponseAsync(userId, sessionId: null);
                return MapServiceResult<DrawingsWktResponse>.Success(data);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı çizimleri getirilirken hata. UserId: {UserId}", userId);
                return MapServiceResult<DrawingsWktResponse>.Failure("Çizimler getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>
        /// Sunucu tarafı (server-side) filtreleme:
        /// 1) Her geometri tablosu için IQueryable üzerinde dinamik Where uygulanır (SQL'e çevrilir).
        /// 2) types parametresinde olmayan tablolar hiç sorgulanmaz.
        /// 3) WKT dönüşümü bellek içinde yapıldıktan sonra birleşik liste sortBy/sortDir ile sıralanır.
        /// </remarks>
        public async Task<MapServiceResult<DrawingArchiveResponse>> GetAllDrawingsAsync(
            int userId,
            string? search = null,
            string? types = null,
            string? sortBy = null,
            string? sortDir = null)
        {
            var (isValid, error, statusCode) = await ValidateUserAsync(userId);
            if (!isValid)
                return MapServiceResult<DrawingArchiveResponse>.Failure(error!, statusCode);

            try
            {
                var requestedTypes = ParseArchiveTypes(types);

                // "None" → istemci hiç tür seçmedi; boş liste döndür
                if (requestedTypes.Contains("None"))
                {
                    return MapServiceResult<DrawingArchiveResponse>.Success(new DrawingArchiveResponse
                    {
                        Drawings = new List<DrawingArchiveItemDto>()
                    });
                }

                var hasSearch = !string.IsNullOrWhiteSpace(search);
                var searchLower = hasSearch ? search!.Trim().ToLower() : null;

                var drawings = new List<DrawingArchiveItemDto>();

                if (requestedTypes.Contains("Point"))
                {
                    IQueryable<PointData> pointQuery = _context.Points
                        .Where(p => p.UserId == userId && !p.IsDeleted);

                    if (hasSearch)
                        pointQuery = pointQuery.Where(x => x.Name.ToLower().Contains(searchLower!));

                    var points = await pointQuery.ToListAsync();
                    drawings.AddRange(points
                        .Where(p => p.Geom != null)
                        .Select(p => ToArchiveItem(
                            p.Id, "Point", "Nokta", p.Name, p.Color, p.Geom, p.CreatedAt)));
                }

                if (requestedTypes.Contains("Line") || requestedTypes.Contains("LineString"))
                {
                    IQueryable<LineData> lineQuery = _context.Lines
                        .Where(l => l.UserId == userId && !l.IsDeleted);

                    if (hasSearch)
                        lineQuery = lineQuery.Where(x => x.Name.ToLower().Contains(searchLower!));

                    var lines = await lineQuery.ToListAsync();
                    drawings.AddRange(lines
                        .Where(l => l.Geom != null)
                        .Select(l => ToArchiveItem(
                            l.Id, "LineString", "Çizgi", l.Name, l.Color, l.Geom, l.CreatedAt)));
                }

                if (requestedTypes.Contains("Polygon"))
                {
                    IQueryable<PolygonData> polygonQuery = _context.Polygons
                        .Where(p => p.UserId == userId && !p.IsDeleted);

                    if (hasSearch)
                        polygonQuery = polygonQuery.Where(x => x.Name.ToLower().Contains(searchLower!));

                    var polygons = await polygonQuery.ToListAsync();
                    drawings.AddRange(polygons
                        .Where(p => p.Geom != null)
                        .Select(p => ToArchiveItem(
                            p.Id, "Polygon", "Poligon", p.Name, p.Color, p.Geom, p.CreatedAt)));
                }

                // ── Birleşik liste sıralaması (bellek içi LINQ) ────────────────
                // sortBy: "name" → Name, aksi halde (varsayılan "date") → CreatedAt
                // sortDir: "asc" → OrderBy, aksi halde (varsayılan "desc") → OrderByDescending
                var sortByName = string.Equals(sortBy, "name", StringComparison.OrdinalIgnoreCase);
                var ascending = string.Equals(sortDir, "asc", StringComparison.OrdinalIgnoreCase);

                List<DrawingArchiveItemDto> sorted;
                if (sortByName)
                {
                    // İsme göre alfabetik sıralama (A-Z / Z-A)
                    sorted = ascending
                        ? drawings.OrderBy(d => d.Name).ThenBy(d => d.Id).ToList()
                        : drawings.OrderByDescending(d => d.Name).ThenByDescending(d => d.Id).ToList();
                }
                else
                {
                    // Oluşturulma tarihine göre sıralama (eskiden yeniye / yeniden eskiye)
                    sorted = ascending
                        ? drawings.OrderBy(d => d.CreatedDate).ThenBy(d => d.Id).ToList()
                        : drawings.OrderByDescending(d => d.CreatedDate).ThenByDescending(d => d.Id).ToList();
                }

                return MapServiceResult<DrawingArchiveResponse>.Success(new DrawingArchiveResponse
                {
                    Drawings = sorted
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Tüm çizimler getirilirken hata. UserId: {UserId}", userId);
                return MapServiceResult<DrawingArchiveResponse>.Failure("Çizimler getirilirken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<WfsGeoJsonResponse>> GetFeaturesAtCoordinateAsync(FeaturesAtCoordinateRequest request)
        {
            if (request.UserId <= 0)
                return MapServiceResult<WfsGeoJsonResponse>.Failure("Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (!await UserExistsAsync(request.UserId))
                return MapServiceResult<WfsGeoJsonResponse>.Failure("Belirtilen kullanıcı bulunamadı.", 400);

            if (!IsValidBbox3857(request.MinX, request.MinY, request.MaxX, request.MaxY))
                return MapServiceResult<WfsGeoJsonResponse>.Failure("Geçersiz BBOX değeri.", 400);

            try
            {
                var features = await _geoServerWfsService.GetFeaturesInBboxAsync(
                    request.UserId,
                    request.MinX,
                    request.MinY,
                    request.MaxX,
                    request.MaxY);

                return MapServiceResult<WfsGeoJsonResponse>.Success(features);
            }
            catch (GeoServerWfsException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Koordinat WFS sorgusu sırasında hata. UserId: {UserId}", request.UserId);
                return MapServiceResult<WfsGeoJsonResponse>.Failure(ex.Message, 500);
            }
        }

        private static readonly HashSet<string> AllowedWfsTypeNames = new(StringComparer.OrdinalIgnoreCase)
        {
            "transit_gis:point_datas",
            "transit_gis:line_datas",
            "transit_gis:polygon_datas",
            "transit_gis:poi_datas",
            "transit_gis:v_transport_stations",
            "transit_gis:v_transport_osrm_routes",
        };

        /// <summary>Kullanıcıya özel kayıt içeren katmanlar; POI ve ulaşım katmanları ortaktır.</summary>
        private static readonly HashSet<string> UserScopedWfsTypeNames = new(StringComparer.OrdinalIgnoreCase)
        {
            "transit_gis:point_datas",
            "transit_gis:line_datas",
            "transit_gis:polygon_datas",
        };

        /// <inheritdoc />
        public async Task<MapServiceResult<WfsGeoJsonResponse>> GetFeaturesByCqlAsync(
            int userId,
            string typeName,
            string cqlFilter,
            int maxFeatures = 100)
        {
            if (string.IsNullOrWhiteSpace(typeName))
                return MapServiceResult<WfsGeoJsonResponse>.Failure("typeName parametresi zorunludur.", 400);

            if (string.IsNullOrWhiteSpace(cqlFilter))
                return MapServiceResult<WfsGeoJsonResponse>.Failure("cqlFilter parametresi zorunludur.", 400);

            if (!AllowedWfsTypeNames.Contains(typeName.Trim()))
                return MapServiceResult<WfsGeoJsonResponse>.Failure("Geçersiz typeName değeri.", 400);

            if (maxFeatures is < 1 or > 500)
                return MapServiceResult<WfsGeoJsonResponse>.Failure("maxFeatures 1–500 arasında olmalıdır.", 400);

            var effectiveFilter = cqlFilter.Trim();
            if (UserScopedWfsTypeNames.Contains(typeName.Trim()))
            {
                if (!IsSelfContainedCql(effectiveFilter))
                    return MapServiceResult<WfsGeoJsonResponse>.Failure("Geçersiz cqlFilter değeri.", 400);

                effectiveFilter = $"({effectiveFilter}) AND user_id = {userId}";
            }

            try
            {
                var features = await _geoServerWfsService.GetFeaturesByCqlAsync(
                    typeName.Trim(),
                    effectiveFilter,
                    maxFeatures);

                return MapServiceResult<WfsGeoJsonResponse>.Success(features);
            }
            catch (GeoServerWfsException)
            {
                throw;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "CQL WFS sorgusu sırasında hata. TypeName: {TypeName}", typeName);
                return MapServiceResult<WfsGeoJsonResponse>.Failure(ex.Message, 500);
            }
        }

        /// <summary>
        /// Filtrenin parantez içine güvenle alınabileceğini doğrular: tırnaklar kapanmalı ve
        /// parantezler dengeli olmalıdır. Aksi halde "x) OR (y" gibi bir filtre user_id koşulunu aşabilir.
        /// </summary>
        private static bool IsSelfContainedCql(string cql)
        {
            var depth = 0;
            char? quote = null;

            foreach (var c in cql)
            {
                if (quote.HasValue)
                {
                    if (c == quote.Value) quote = null;
                }
                else if (c is '\'' or '"')
                {
                    quote = c;
                }
                else if (c == '(')
                {
                    depth++;
                }
                else if (c == ')' && --depth < 0)
                {
                    return false;
                }
            }

            return depth == 0 && !quote.HasValue;
        }

        private const double WebMercatorHalfWorld = 20037508.34;

        private static bool IsValidBbox3857(double minX, double minY, double maxX, double maxY) =>
            minX is >= -WebMercatorHalfWorld and <= WebMercatorHalfWorld
            && maxX is >= -WebMercatorHalfWorld and <= WebMercatorHalfWorld
            && minY is >= -WebMercatorHalfWorld and <= WebMercatorHalfWorld
            && maxY is >= -WebMercatorHalfWorld and <= WebMercatorHalfWorld
            && minX <= maxX
            && minY <= maxY;

        /// <summary>
        /// types query parametresini ("Point,Line,Polygon") büyük/küçük harf duyarsız bir kümeye çevirir.
        /// Boş veya null ise tüm geometri türleri dahil edilir.
        /// </summary>
        private static HashSet<string> ParseArchiveTypes(string? types)
        {
            if (string.IsNullOrWhiteSpace(types))
            {
                return new HashSet<string>(StringComparer.OrdinalIgnoreCase)
                {
                    "Point", "Line", "LineString", "Polygon"
                };
            }

            return types
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<DeleteDrawingResponse>> DeleteDrawingAsync(DeleteDrawingRequest request)
        {
            if (request.UserId <= 0)
                return MapServiceResult<DeleteDrawingResponse>.Failure("Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (request.Id <= 0)
                return MapServiceResult<DeleteDrawingResponse>.Failure("Geçerli bir çizim Id'si gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.GeometryType))
                return MapServiceResult<DeleteDrawingResponse>.Failure("Geometri tipi boş olamaz.", 400);

            if (!await UserExistsAsync(request.UserId))
                return MapServiceResult<DeleteDrawingResponse>.Failure("Belirtilen kullanıcı bulunamadı.", 404);

            var permissionDenied = await CheckGeometryPermissionAsync<DeleteDrawingResponse>(request.UserId, request.GeometryType);
            if (permissionDenied != null)
                return permissionDenied;

            try
            {
                var now = DateTime.UtcNow;
                var deleted = false;
                string? logName = null;
                string? logColor = null;
                Geometry? logGeometry = null;

                switch (request.GeometryType)
                {
                    case "Point":
                        var point = await _context.Points
                            .FirstOrDefaultAsync(p => p.Id == request.Id && p.UserId == request.UserId && !p.IsDeleted);
                        if (point != null)
                        {
                            logName = point.Name;
                            logColor = point.Color;
                            logGeometry = point.Geom;
                            point.IsDeleted = true;
                            point.ModifiedDate = now;
                            deleted = true;
                        }
                        break;

                    case "LineString":
                        var line = await _context.Lines
                            .FirstOrDefaultAsync(l => l.Id == request.Id && l.UserId == request.UserId && !l.IsDeleted);
                        if (line != null)
                        {
                            logName = line.Name;
                            logColor = line.Color;
                            logGeometry = line.Geom;
                            line.IsDeleted = true;
                            line.ModifiedDate = now;
                            deleted = true;
                        }
                        break;

                    case "Polygon":
                        var polygon = await _context.Polygons
                            .FirstOrDefaultAsync(p => p.Id == request.Id && p.UserId == request.UserId && !p.IsDeleted);
                        if (polygon != null)
                        {
                            logName = polygon.Name;
                            logColor = polygon.Color;
                            logGeometry = polygon.Geom;
                            polygon.IsDeleted = true;
                            polygon.ModifiedDate = now;
                            deleted = true;
                        }
                        break;

                    default:
                        return MapServiceResult<DeleteDrawingResponse>.Failure(
                            $"Desteklenmeyen geometri tipi: {request.GeometryType}", 400);
                }

                if (!deleted)
                    return MapServiceResult<DeleteDrawingResponse>.Failure("Çizim bulunamadı.", 404);

                await _context.SaveChangesAsync();

                await TryLogGeometryOperationAsync(
                    "Çizim Silindi",
                    request.GeometryType,
                    request.UserId,
                    logName,
                    logColor,
                    logGeometry);

                _logger.LogInformation(
                    "Çizim silindi. Type: {Type}, Id: {Id}, UserId: {UserId}",
                    request.GeometryType, request.Id, request.UserId);

                return MapServiceResult<DeleteDrawingResponse>.Success(new DeleteDrawingResponse());
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Çizim silinirken hata oluştu.");
                return MapServiceResult<DeleteDrawingResponse>.Failure("Silme sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<RemoveFromSessionResponse>> RemoveFromSessionAsync(SessionClearRequest request)
        {
            if (request.UserId <= 0)
                return MapServiceResult<RemoveFromSessionResponse>.Failure("Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.SessionId))
                return MapServiceResult<RemoveFromSessionResponse>.Failure("Geçerli bir oturum Id'si gönderilmelidir.", 400);

            if (!await UserExistsAsync(request.UserId))
                return MapServiceResult<RemoveFromSessionResponse>.Failure("Belirtilen kullanıcı bulunamadı.", 404);

            try
            {
                var now = DateTime.UtcNow;

                var points = await _context.Points
                    .Where(p => p.UserId == request.UserId && p.SessionId == request.SessionId && !p.IsDeleted)
                    .ToListAsync();

                var lines = await _context.Lines
                    .Where(l => l.UserId == request.UserId && l.SessionId == request.SessionId && !l.IsDeleted)
                    .ToListAsync();

                var polygons = await _context.Polygons
                    .Where(p => p.UserId == request.UserId && p.SessionId == request.SessionId && !p.IsDeleted)
                    .ToListAsync();

                DetachFromSession(points, now);
                DetachFromSession(lines, now);
                DetachFromSession(polygons, now);

                await _context.SaveChangesAsync();

                var detachedCount = points.Count + lines.Count + polygons.Count;

                _logger.LogInformation(
                    "Çizimler oturumdan ayrıldı. UserId: {UserId}, SessionId: {SessionId}, Count: {Count}",
                    request.UserId, request.SessionId, detachedCount);

                return MapServiceResult<RemoveFromSessionResponse>.Success(new RemoveFromSessionResponse
                {
                    Message = "Çizimler oturumdan çıkarıldı",
                    DetachedCount = detachedCount
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Oturumdan ayırma sırasında hata oluştu.");
                return MapServiceResult<RemoveFromSessionResponse>.Failure("İşlem sırasında bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<AttachToSessionResponse>> AttachToSessionAsync(AttachToSessionRequest request)
        {
            if (request.UserId <= 0)
                return MapServiceResult<AttachToSessionResponse>.Failure("Geçerli bir kullanıcı Id'si gönderilmelidir.", 400);

            if (request.DrawingId <= 0)
                return MapServiceResult<AttachToSessionResponse>.Failure("Geçerli bir çizim Id'si gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.SessionId))
                return MapServiceResult<AttachToSessionResponse>.Failure("Geçerli bir oturum Id'si gönderilmelidir.", 400);

            if (string.IsNullOrWhiteSpace(request.GeometryType))
                return MapServiceResult<AttachToSessionResponse>.Failure("Geometri tipi boş olamaz.", 400);

            if (!await UserExistsAsync(request.UserId))
                return MapServiceResult<AttachToSessionResponse>.Failure("Belirtilen kullanıcı bulunamadı.", 404);

            try
            {
                var now = DateTime.UtcNow;
                var attached = false;

                switch (request.GeometryType)
                {
                    case "Point":
                        var point = await _context.Points
                            .FirstOrDefaultAsync(p => p.Id == request.DrawingId && p.UserId == request.UserId && !p.IsDeleted);
                        if (point != null)
                        {
                            point.SessionId = request.SessionId;
                            point.ModifiedDate = now;
                            attached = true;
                        }
                        break;

                    case "LineString":
                        var line = await _context.Lines
                            .FirstOrDefaultAsync(l => l.Id == request.DrawingId && l.UserId == request.UserId && !l.IsDeleted);
                        if (line != null)
                        {
                            line.SessionId = request.SessionId;
                            line.ModifiedDate = now;
                            attached = true;
                        }
                        break;

                    case "Polygon":
                        var polygon = await _context.Polygons
                            .FirstOrDefaultAsync(p => p.Id == request.DrawingId && p.UserId == request.UserId && !p.IsDeleted);
                        if (polygon != null)
                        {
                            polygon.SessionId = request.SessionId;
                            polygon.ModifiedDate = now;
                            attached = true;
                        }
                        break;

                    default:
                        return MapServiceResult<AttachToSessionResponse>.Failure(
                            "Geçersiz geometri tipi. Point, LineString veya Polygon olmalıdır.", 400);
                }

                if (!attached)
                    return MapServiceResult<AttachToSessionResponse>.Failure("Belirtilen çizim bulunamadı.", 404);

                await _context.SaveChangesAsync();

                _logger.LogInformation(
                    "Çizim oturuma bağlandı. UserId: {UserId}, DrawingId: {DrawingId}, SessionId: {SessionId}",
                    request.UserId, request.DrawingId, request.SessionId);

                return MapServiceResult<AttachToSessionResponse>.Success(new AttachToSessionResponse
                {
                    Message = "Çizim oturuma bağlandı",
                    DrawingId = request.DrawingId,
                    SessionId = request.SessionId
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Oturuma bağlama sırasında hata oluştu.");
                return MapServiceResult<AttachToSessionResponse>.Failure("İşlem sırasında bir hata oluştu.", 500);
            }
        }

        // --- Yardımcı özel metotlar ---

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

        private async Task<ActiveDrawingsResponse> BuildActiveDrawingsResponseAsync(int userId, string sessionId)
        {
            var points = await _context.Points
                .Where(p => p.UserId == userId && !p.IsDeleted && p.SessionId == sessionId && p.SessionId != "")
                .ToListAsync();

            var lines = await _context.Lines
                .Where(l => l.UserId == userId && !l.IsDeleted && l.SessionId == sessionId && l.SessionId != "")
                .ToListAsync();

            var polygons = await _context.Polygons
                .Where(p => p.UserId == userId && !p.IsDeleted && p.SessionId == sessionId && p.SessionId != "")
                .ToListAsync();

            return new ActiveDrawingsResponse
            {
                Points = points
                    .Where(p => p.Geom != null)
                    .Select(p => ToActiveItem(p.Id, "Point", p.Name, p.Color, p.Geom))
                    .ToList(),
                Lines = lines
                    .Where(l => l.Geom != null)
                    .Select(l => ToActiveItem(l.Id, "LineString", l.Name, l.Color, l.Geom))
                    .ToList(),
                Polygons = polygons
                    .Where(p => p.Geom != null)
                    .Select(p => ToActiveItem(p.Id, "Polygon", p.Name, p.Color, p.Geom))
                    .ToList()
            };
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

        private async Task<DrawingsWktResponse> BuildWktResponseAsync(int userId, string? sessionId)
        {
            var pointQuery = _context.Points.Where(p => p.UserId == userId && !p.IsDeleted);
            var lineQuery = _context.Lines.Where(l => l.UserId == userId && !l.IsDeleted);
            var polygonQuery = _context.Polygons.Where(p => p.UserId == userId && !p.IsDeleted);

            if (!string.IsNullOrWhiteSpace(sessionId))
            {
                pointQuery = pointQuery.Where(p => p.SessionId == sessionId);
                lineQuery = lineQuery.Where(l => l.SessionId == sessionId);
                polygonQuery = polygonQuery.Where(p => p.SessionId == sessionId);
            }

            var pointEntities = await pointQuery.ToListAsync();
            var lineEntities = await lineQuery.ToListAsync();
            var polygonEntities = await polygonQuery.ToListAsync();

            return new DrawingsWktResponse
            {
                Points = pointEntities.Where(p => p.Geom != null).Select(p => _wktWriter.Write(p.Geom)).ToList(),
                Lines = lineEntities.Where(l => l.Geom != null).Select(l => _wktWriter.Write(l.Geom)).ToList(),
                Polygons = polygonEntities.Where(p => p.Geom != null).Select(p => _wktWriter.Write(p.Geom)).ToList()
            };
        }

        /// <summary>
        /// Entity alanlarını arşiv DTO'suna map eder.
        /// CreatedAt entity'den okunur; DTO CreatedDate alanı geriye dönük API uyumluluğu için aynı değeri taşır.
        /// </summary>
        private DrawingArchiveItemDto ToArchiveItem(
            int id, string geometryType, string typeLabel, string name, string color,
            Geometry geom, DateTime createdDate) =>
            new()
            {
                Id = id,
                GeometryType = geometryType,
                Type = typeLabel,
                Name = string.IsNullOrWhiteSpace(name) ? "-" : name,
                Color = string.IsNullOrWhiteSpace(color) ? "#3388ff" : color,
                Wkt = _wktWriter.Write(geom),
                CreatedDate = createdDate,
                Date = createdDate
            };

        private static void SoftDeleteEntities<T>(IEnumerable<T> entities, DateTime now) where T : class
        {
            foreach (var entity in entities)
            {
                switch (entity)
                {
                    case PointData point:
                        point.IsDeleted = true;
                        point.ModifiedDate = now;
                        break;
                    case LineData line:
                        line.IsDeleted = true;
                        line.ModifiedDate = now;
                        break;
                    case PolygonData polygon:
                        polygon.IsDeleted = true;
                        polygon.ModifiedDate = now;
                        break;
                }
            }
        }

        private static void DetachFromSession<T>(IEnumerable<T> entities, DateTime now) where T : class
        {
            foreach (var entity in entities)
            {
                switch (entity)
                {
                    case PointData point:
                        point.SessionId = string.Empty;
                        point.ModifiedDate = now;
                        break;
                    case LineData line:
                        line.SessionId = string.Empty;
                        line.ModifiedDate = now;
                        break;
                    case PolygonData polygon:
                        polygon.SessionId = string.Empty;
                        polygon.ModifiedDate = now;
                        break;
                }
            }
        }

        /// <summary>
        /// Harita geometri işlemi öncesi RBAC yetki kontrolü yapar.
        /// Yetki yoksa 403 Forbidden döner; aksi halde null (devam edilebilir).
        /// </summary>
        private async Task<MapServiceResult<T>?> CheckGeometryPermissionAsync<T>(int userId, string geometryType)
        {
            var normalizedType = NormalizeGeometryType(geometryType);
            var requiredPermission = RbacConstants.GetPermissionForGeometryType(normalizedType);

            if (requiredPermission == null)
                return MapServiceResult<T>.Failure("Desteklenmeyen geometri tipi.", 400);

            var hasPermission = await _adminService.UserHasPermissionAsync(userId, requiredPermission);
            if (!hasPermission)
            {
                _logger.LogWarning(
                    "Yetkisiz geometri işlemi engellendi. UserId: {UserId}, Tip: {Type}, GerekliYetki: {Permission}",
                    userId, geometryType, requiredPermission);

                return MapServiceResult<T>.Failure(
                    $"Bu işlem için '{requiredPermission}' yetkisi gereklidir.", 403);
            }

            return null;
        }

        /// <summary>Frontend'den gelen geometri tip adlarını standart forma çevirir.</summary>
        private static string NormalizeGeometryType(string geometryType)
        {
            if (geometryType.Equals("Line", StringComparison.OrdinalIgnoreCase))
                return "LineString";

            return geometryType;
        }

        private async Task<string> GetUsernameAsync(int userId)
        {
            return await _context.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => u.Username)
                .FirstOrDefaultAsync() ?? userId.ToString();
        }

        private async Task TryLogGeometryOperationAsync(
            string actionName,
            string geometryType,
            int userId,
            string? geometryName,
            string? colorCode,
            Geometry? geometry)
        {
            var username = await GetUsernameAsync(userId);
            var log = SystemLogHelper.CreateGeometryLog(
                actionName,
                geometryType,
                username,
                geometryName,
                colorCode,
                geometry);

            await _adminService.AddSystemLogAsync(log);
        }
    }
}
