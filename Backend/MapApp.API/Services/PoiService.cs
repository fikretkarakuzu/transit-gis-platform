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
    /// POI kategori ağacı ve POI kayıtlarının CRUD iş mantığı.
    /// Yetki kontrolü IAdminService üzerinden yapılır; geometri WKT ile EPSG:4326 olarak saklanır.
    /// </summary>
    public class PoiService : IPoiService
    {
        private readonly AppDbContext _context;
        private readonly IAdminService _adminService;
        private readonly ILogger<PoiService> _logger;
        private readonly WKTReader _wktReader = new();
        private readonly WKTWriter _wktWriter = new();

        public PoiService(
            AppDbContext context,
            IAdminService adminService,
            ILogger<PoiService> logger)
        {
            _context = context;
            _adminService = adminService;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<PoiCategoryTreeDto>>> GetCategoryTreeAsync()
        {
            try
            {
                var categories = await _context.PoiCategories
                    .AsNoTracking()
                    .OrderBy(c => c.Name)
                    .Select(c => new PoiCategoryDto
                    {
                        Id = c.Id,
                        Name = c.Name,
                        ParentId = c.ParentId,
                        IsActive = c.IsActive,
                        CreatedAt = c.CreatedAt
                    })
                    .ToListAsync();

                return MapServiceResult<List<PoiCategoryTreeDto>>.Success(BuildTree(categories));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI kategori ağacı alınırken hata oluştu.");
                return MapServiceResult<List<PoiCategoryTreeDto>>.Failure("Kategori ağacı alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<PoiCategoryDto>> CreateCategoryAsync(CreatePoiCategoryRequest request)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(request.Name))
                    return MapServiceResult<PoiCategoryDto>.Failure("Kategori adı boş olamaz.", 400);

                var name = request.Name.Trim();

                if (request.ParentId.HasValue)
                {
                    var parentExists = await _context.PoiCategories
                        .AnyAsync(c => c.Id == request.ParentId.Value);
                    if (!parentExists)
                        return MapServiceResult<PoiCategoryDto>.Failure("Üst kategori bulunamadı.", 400);
                }

                var duplicate = await _context.PoiCategories.AnyAsync(c =>
                    c.Name.ToLower() == name.ToLower() && c.ParentId == request.ParentId);
                if (duplicate)
                    return MapServiceResult<PoiCategoryDto>.Failure(
                        "Bu üst kategori altında aynı isimde bir kategori zaten var.", 400);

                var entity = new PoiCategory
                {
                    Name = name,
                    ParentId = request.ParentId,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow
                };

                _context.PoiCategories.Add(entity);
                await _context.SaveChangesAsync();

                return MapServiceResult<PoiCategoryDto>.Success(ToCategoryDto(entity), 201);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI kategorisi oluşturulurken hata oluştu.");
                return MapServiceResult<PoiCategoryDto>.Failure("Kategori oluşturulamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<PoiCategoryDto>> UpdateCategoryAsync(int id, UpdatePoiCategoryRequest request)
        {
            try
            {
                if (id <= 0)
                    return MapServiceResult<PoiCategoryDto>.Failure("Geçersiz kategori kimliği.", 400);

                if (string.IsNullOrWhiteSpace(request.Name))
                    return MapServiceResult<PoiCategoryDto>.Failure("Kategori adı boş olamaz.", 400);

                var entity = await _context.PoiCategories.FirstOrDefaultAsync(c => c.Id == id);
                if (entity == null)
                    return MapServiceResult<PoiCategoryDto>.Failure("Kategori bulunamadı.", 404);

                var name = request.Name.Trim();
                var newParentId = request.ParentId;

                if (newParentId == id)
                    return MapServiceResult<PoiCategoryDto>.Failure(
                        "Kategori kendi üst kategorisi olamaz.", 400);

                if (newParentId.HasValue)
                {
                    var parentExists = await _context.PoiCategories
                        .AnyAsync(c => c.Id == newParentId.Value);
                    if (!parentExists)
                        return MapServiceResult<PoiCategoryDto>.Failure("Üst kategori bulunamadı.", 400);

                    if (await WouldCreateCycleAsync(id, newParentId.Value))
                        return MapServiceResult<PoiCategoryDto>.Failure(
                            "Bu üst kategori atanamaz; döngüsel hiyerarşi oluşur.", 400);
                }

                var duplicate = await _context.PoiCategories.AnyAsync(c =>
                    c.Id != id
                    && c.Name.ToLower() == name.ToLower()
                    && c.ParentId == newParentId);
                if (duplicate)
                    return MapServiceResult<PoiCategoryDto>.Failure(
                        "Bu üst kategori altında aynı isimde bir kategori zaten var.", 400);

                entity.Name = name;
                entity.ParentId = newParentId;
                if (request.IsActive.HasValue)
                    entity.IsActive = request.IsActive.Value;

                await _context.SaveChangesAsync();
                return MapServiceResult<PoiCategoryDto>.Success(ToCategoryDto(entity));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI kategorisi güncellenirken hata. Id: {Id}", id);
                return MapServiceResult<PoiCategoryDto>.Failure("Kategori güncellenemedi.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<string>> DeleteCategoryAsync(int id)
        {
            try
            {
                var entity = await _context.PoiCategories
                    .Include(c => c.Children)
                    .FirstOrDefaultAsync(c => c.Id == id);

                if (entity == null)
                    return MapServiceResult<string>.Failure("Kategori bulunamadı.", 404);

                if (entity.Children.Any(c => !c.IsDeleted))
                    return MapServiceResult<string>.Failure(
                        "Alt kategorileri olan bir kategori silinemez. Önce alt kategorileri silin.", 400);

                var hasPois = await _context.Pois.AnyAsync(p => p.CategoryId == id);
                if (hasPois)
                    return MapServiceResult<string>.Failure(
                        "Bu kategoriye bağlı POI kayıtları var; önce POI'leri taşıyın veya silin.", 400);

                entity.IsDeleted = true;
                entity.IsActive = false;
                await _context.SaveChangesAsync();

                return MapServiceResult<string>.Success("Kategori silindi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI kategorisi silinirken hata. Id: {Id}", id);
                return MapServiceResult<string>.Failure("Kategori silinemedi.", 500);
            }
        }

        /// <inheritdoc />
        /// <remarks>Okuma tüm yetkili rollere açıktır; UserId filtresi uygulanmaz.</remarks>
        public async Task<MapServiceResult<List<PoiDto>>> GetPoisAsync()
        {
            try
            {
                var pois = await _context.Pois
                    .AsNoTracking()
                    .Include(p => p.Category)
                    .Include(p => p.User)
                    .OrderByDescending(p => p.CreatedAt)
                    .ToListAsync();

                var categoryLookup = await LoadCategoryNameLookupAsync();
                var dtos = pois.Select(p => ToPoiDto(p, categoryLookup)).ToList();

                return MapServiceResult<List<PoiDto>>.Success(dtos);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI listesi alınırken hata oluştu.");
                return MapServiceResult<List<PoiDto>>.Failure("POI listesi alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<PoiDto>> GetPoiByIdAsync(int id)
        {
            try
            {
                var poi = await _context.Pois
                    .AsNoTracking()
                    .Include(p => p.Category)
                    .Include(p => p.User)
                    .FirstOrDefaultAsync(p => p.Id == id);

                if (poi == null)
                    return MapServiceResult<PoiDto>.Failure("POI bulunamadı.", 404);

                var categoryLookup = await LoadCategoryNameLookupAsync();
                return MapServiceResult<PoiDto>.Success(ToPoiDto(poi, categoryLookup));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI detayı alınırken hata. Id: {Id}", id);
                return MapServiceResult<PoiDto>.Failure("POI detayı alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<PoiSearchResultDto>>> SearchPoisAsync(string query)
        {
            if (string.IsNullOrWhiteSpace(query))
                return MapServiceResult<List<PoiSearchResultDto>>.Failure("Arama metni boş olamaz.", 400);

            var term = query.Trim();
            // ILIKE joker karakterlerinin literal aranmasını engelle
            var pattern = $"%{EscapeILikePattern(term)}%";

            try
            {
                var rows = await _context.Pois
                    .AsNoTracking()
                    .Include(p => p.Category)
                    .Where(p =>
                        EF.Functions.ILike(p.Name, pattern)
                        || (p.Category != null && EF.Functions.ILike(p.Category.Name, pattern)))
                    .OrderBy(p => p.Name)
                    .Take(50)
                    .ToListAsync();

                var results = rows
                    .Where(p => p.Geom != null)
                    .Select(p =>
                    {
                        var point = p.Geom as Point ?? p.Geom.Centroid;
                        return new PoiSearchResultDto
                        {
                            Id = p.Id,
                            Name = p.Name,
                            CategoryName = p.Category?.Name ?? string.Empty,
                            X = point.X,
                            Y = point.Y,
                            Wkt = _wktWriter.Write(p.Geom)
                        };
                    })
                    .ToList();

                return MapServiceResult<List<PoiSearchResultDto>>.Success(results);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI araması sırasında hata. Query: {Query}", term);
                return MapServiceResult<List<PoiSearchResultDto>>.Failure("POI araması yapılamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<PoiDto>> CreatePoiAsync(CreatePoiRequest request, int actorUserId)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return MapServiceResult<PoiDto>.Failure("POI adı boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.Wkt))
                return MapServiceResult<PoiDto>.Failure("WKT verisi boş olamaz.", 400);

            if (actorUserId <= 0)
                return MapServiceResult<PoiDto>.Failure("Geçerli bir kullanıcı kimliği gereklidir.", 400);

            var permissionDenied = await CheckPoiPermissionAsync<PoiDto>(actorUserId, RbacConstants.PoiCreate);
            if (permissionDenied != null)
                return permissionDenied;

            try
            {
                var userExists = await _context.Users.AnyAsync(u => u.Id == actorUserId);
                if (!userExists)
                    return MapServiceResult<PoiDto>.Failure("Belirtilen kullanıcı bulunamadı.", 400);

                var category = await _context.PoiCategories.FirstOrDefaultAsync(c => c.Id == request.CategoryId);
                if (category == null)
                    return MapServiceResult<PoiDto>.Failure("Kategori bulunamadı.", 400);

                Geometry geometry;
                try
                {
                    geometry = _wktReader.Read(request.Wkt);
                    geometry.SRID = 4326;
                }
                catch (ParseException)
                {
                    return MapServiceResult<PoiDto>.Failure("Geçersiz WKT formatı.", 400);
                }

                if (geometry.OgcGeometryType != OgcGeometryType.Point)
                    return MapServiceResult<PoiDto>.Failure("POI yalnızca Point geometrisi olabilir.", 400);

                if (!WorkingHoursNormalizer.TryNormalize(request.WorkingHours, out var workingHours, out var hoursError))
                    return MapServiceResult<PoiDto>.Failure(hoursError!, 400);

                var now = DateTime.UtcNow;
                var entity = new Poi
                {
                    Name = request.Name.Trim(),
                    CategoryId = request.CategoryId,
                    WorkingHours = workingHours,
                    Geom = geometry,
                    UserId = actorUserId,
                    IsActive = true,
                    CreatedAt = now,
                    ModifiedDate = now
                };

                _context.Pois.Add(entity);
                await _context.SaveChangesAsync();

                await _context.Entry(entity).Reference(p => p.User).LoadAsync();
                entity.Category = category;

                var categoryLookup = await LoadCategoryNameLookupAsync();
                await TryLogPoiOperationAsync(
                    "POI Oluşturuldu",
                    entity.User?.Username ?? "—",
                    entity.Name,
                    entity.Geom);

                _logger.LogInformation(
                    "POI kaydedildi. Id: {Id}, UserId: {UserId}, CategoryId: {CategoryId}",
                    entity.Id, entity.UserId, entity.CategoryId);

                return MapServiceResult<PoiDto>.Success(ToPoiDto(entity, categoryLookup), 201);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI oluşturulurken hata oluştu.");
                return MapServiceResult<PoiDto>.Failure("POI kaydedilemedi.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<PoiDto>> UpdatePoiAsync(int id, UpdatePoiRequest request, int actorUserId)
        {
            if (id <= 0)
                return MapServiceResult<PoiDto>.Failure("Geçersiz POI kimliği.", 400);

            if (string.IsNullOrWhiteSpace(request.Name))
                return MapServiceResult<PoiDto>.Failure("POI adı boş olamaz.", 400);

            if (actorUserId <= 0)
                return MapServiceResult<PoiDto>.Failure("Geçerli bir kullanıcı kimliği gereklidir.", 400);

            var permissionDenied = await CheckPoiPermissionAsync<PoiDto>(actorUserId, RbacConstants.PoiEdit);
            if (permissionDenied != null)
                return permissionDenied;

            try
            {
                var entity = await _context.Pois
                    .Include(p => p.Category)
                    .Include(p => p.User)
                    .FirstOrDefaultAsync(p => p.Id == id);

                if (entity == null)
                    return MapServiceResult<PoiDto>.Failure("POI bulunamadı.", 404);

                var ownershipDenied = await EnsureCanModifyPoiAsync<PoiDto>(entity, actorUserId);
                if (ownershipDenied != null)
                    return ownershipDenied;

                if (!WorkingHoursNormalizer.TryNormalize(request.WorkingHours, out var workingHours, out var hoursError))
                    return MapServiceResult<PoiDto>.Failure(hoursError!, 400);

                var categoryExists = await _context.PoiCategories.AnyAsync(c => c.Id == request.CategoryId);
                if (!categoryExists)
                    return MapServiceResult<PoiDto>.Failure("Kategori bulunamadı.", 400);

                if (!string.IsNullOrWhiteSpace(request.Wkt))
                {
                    try
                    {
                        var geometry = _wktReader.Read(request.Wkt);
                        geometry.SRID = 4326;
                        if (geometry.OgcGeometryType != OgcGeometryType.Point)
                            return MapServiceResult<PoiDto>.Failure("POI yalnızca Point geometrisi olabilir.", 400);

                        entity.Geom = geometry;
                    }
                    catch (ParseException)
                    {
                        return MapServiceResult<PoiDto>.Failure("Geçersiz WKT formatı.", 400);
                    }
                }

                entity.Name = request.Name.Trim();
                entity.CategoryId = request.CategoryId;
                entity.WorkingHours = workingHours;
                entity.ModifiedDate = DateTime.UtcNow;

                await _context.SaveChangesAsync();
                await _context.Entry(entity).Reference(p => p.Category).LoadAsync();

                var categoryLookup = await LoadCategoryNameLookupAsync();
                await TryLogPoiOperationAsync(
                    "POI Güncellendi",
                    await GetUsernameAsync(actorUserId),
                    entity.Name,
                    entity.Geom);

                return MapServiceResult<PoiDto>.Success(ToPoiDto(entity, categoryLookup));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI güncellenirken hata. Id: {Id}", id);
                return MapServiceResult<PoiDto>.Failure("POI güncellenemedi.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<string>> DeletePoiAsync(int id, int actorUserId)
        {
            if (actorUserId <= 0)
                return MapServiceResult<string>.Failure("Geçerli bir kullanıcı kimliği gereklidir.", 400);

            var permissionDenied = await CheckPoiPermissionAsync<string>(actorUserId, RbacConstants.PoiDelete);
            if (permissionDenied != null)
                return permissionDenied;

            try
            {
                var entity = await _context.Pois.FirstOrDefaultAsync(p => p.Id == id);
                if (entity == null)
                    return MapServiceResult<string>.Failure("POI bulunamadı.", 404);

                var ownershipDenied = await EnsureCanModifyPoiAsync<string>(entity, actorUserId);
                if (ownershipDenied != null)
                    return ownershipDenied;

                entity.IsDeleted = true;
                entity.IsActive = false;
                entity.ModifiedDate = DateTime.UtcNow;
                await _context.SaveChangesAsync();

                await TryLogPoiOperationAsync(
                    "POI Silindi",
                    await GetUsernameAsync(actorUserId),
                    entity.Name,
                    entity.Geom);

                return MapServiceResult<string>.Success("POI silindi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "POI silinirken hata. Id: {Id}", id);
                return MapServiceResult<string>.Failure("POI silinemedi.", 500);
            }
        }

        /// <summary>
        /// cbsadmin / Sistem Yöneticisi: serbest.
        /// cbsoperator: yalnızca kendi POI kaydı.
        /// Diğer roller: 403.
        /// </summary>
        private async Task<MapServiceResult<T>?> EnsureCanModifyPoiAsync<T>(Poi entity, int actorUserId)
        {
            var roles = await _context.UserRoles
                .AsNoTracking()
                .Where(ur => ur.UserId == actorUserId)
                .Select(ur => ur.Role.Name)
                .ToListAsync();

            var isAdmin = roles.Any(r =>
                string.Equals(r, RbacConstants.CbsAdminRoleName, StringComparison.OrdinalIgnoreCase)
                || string.Equals(r, RbacConstants.SystemAdminRoleName, StringComparison.OrdinalIgnoreCase));

            if (isAdmin)
                return null;

            var isOperator = roles.Any(r =>
                string.Equals(r, RbacConstants.CbsOperatorRoleName, StringComparison.OrdinalIgnoreCase));

            if (isOperator)
            {
                if (entity.UserId != actorUserId)
                {
                    _logger.LogWarning(
                        "Operatör başkasının POI kaydına erişmeye çalıştı. ActorUserId: {ActorUserId}, PoiUserId: {PoiUserId}, PoiId: {PoiId}",
                        actorUserId, entity.UserId, entity.Id);
                    return MapServiceResult<T>.Failure("Bu POI kaydını yalnızca sahibi veya yönetici düzenleyebilir.", 403);
                }

                return null;
            }

            return MapServiceResult<T>.Failure("Bu işlem için yetkiniz yok.", 403);
        }

        private async Task<MapServiceResult<T>?> CheckPoiPermissionAsync<T>(int userId, string systemName)
        {
            var hasPermission = await _adminService.UserHasPermissionAsync(userId, systemName);
            if (hasPermission)
                return null;

            _logger.LogWarning(
                "Yetkisiz POI işlemi engellendi. UserId: {UserId}, GerekliYetki: {Permission}",
                userId, systemName);

            return MapServiceResult<T>.Failure($"Bu işlem için '{systemName}' yetkisi gereklidir.", 403);
        }

        private static string EscapeILikePattern(string value) =>
            value
                .Replace("\\", "\\\\", StringComparison.Ordinal)
                .Replace("%", "\\%", StringComparison.Ordinal)
                .Replace("_", "\\_", StringComparison.Ordinal);

        private async Task<bool> WouldCreateCycleAsync(int categoryId, int newParentId)
        {
            var currentId = newParentId;
            var visited = new HashSet<int>();

            while (currentId > 0)
            {
                if (currentId == categoryId)
                    return true;

                if (!visited.Add(currentId))
                    return true;

                var parentId = await _context.PoiCategories
                    .AsNoTracking()
                    .Where(c => c.Id == currentId)
                    .Select(c => c.ParentId)
                    .FirstOrDefaultAsync();

                if (!parentId.HasValue)
                    break;

                currentId = parentId.Value;
            }

            return false;
        }

        private async Task<Dictionary<int, (string Name, int? ParentId)>> LoadCategoryNameLookupAsync()
        {
            return await _context.PoiCategories
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(c => !c.IsDeleted)
                .ToDictionaryAsync(c => c.Id, c => (c.Name, c.ParentId));
        }

        private string BuildCategoryPath(int categoryId, Dictionary<int, (string Name, int? ParentId)> lookup)
        {
            var segments = new List<string>();
            var currentId = categoryId;
            var guard = 0;

            while (lookup.TryGetValue(currentId, out var node) && guard++ < 32)
            {
                segments.Add(node.Name);
                if (!node.ParentId.HasValue)
                    break;
                currentId = node.ParentId.Value;
            }

            segments.Reverse();
            return string.Join(" > ", segments);
        }

        /// <summary>İşlem logu için kullanıcı adı; kayıt sahibi değil, işlemi yapan kullanıcı.</summary>
        private async Task<string> GetUsernameAsync(int userId) =>
            await _context.Users
                .AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => u.Username)
                .FirstOrDefaultAsync() ?? "—";

        private async Task TryLogPoiOperationAsync(
            string actionName,
            string username,
            string? geometryName,
            Geometry? geometry)
        {
            try
            {
                var log = SystemLogHelper.CreateGeometryLog(
                    actionName,
                    "Poi",
                    username,
                    geometryName,
                    "#000000",
                    geometry);
                await _adminService.AddSystemLogAsync(log);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "POI işlem logu yazılamadı: {ActionName}", actionName);
            }
        }

        private static List<PoiCategoryTreeDto> BuildTree(List<PoiCategoryDto> flat)
        {
            var nodeMap = flat.ToDictionary(
                c => c.Id,
                c => new PoiCategoryTreeDto
                {
                    Id = c.Id,
                    Name = c.Name,
                    ParentId = c.ParentId,
                    IsActive = c.IsActive,
                    CreatedAt = c.CreatedAt
                });

            var roots = new List<PoiCategoryTreeDto>();

            foreach (var node in nodeMap.Values.OrderBy(n => n.Name))
            {
                if (node.ParentId.HasValue && nodeMap.TryGetValue(node.ParentId.Value, out var parent))
                    parent.Children.Add(node);
                else
                    roots.Add(node);
            }

            return roots;
        }

        private static PoiCategoryDto ToCategoryDto(PoiCategory entity) => new()
        {
            Id = entity.Id,
            Name = entity.Name,
            ParentId = entity.ParentId,
            IsActive = entity.IsActive,
            CreatedAt = entity.CreatedAt
        };

        private PoiDto ToPoiDto(Poi entity, Dictionary<int, (string Name, int? ParentId)> categoryLookup) => new()
        {
            Id = entity.Id,
            Name = entity.Name,
            CategoryId = entity.CategoryId,
            CategoryName = entity.Category?.Name
                ?? (categoryLookup.TryGetValue(entity.CategoryId, out var cat) ? cat.Name : string.Empty),
            CategoryPath = BuildCategoryPath(entity.CategoryId, categoryLookup),
            WorkingHours = entity.WorkingHours,
            Wkt = entity.Geom != null ? _wktWriter.Write(entity.Geom) : string.Empty,
            UserId = entity.UserId,
            Username = entity.User?.Username ?? entity.UserId.ToString(),
            CreatedAt = entity.CreatedAt,
            IsActive = entity.IsActive
        };
    }
}

