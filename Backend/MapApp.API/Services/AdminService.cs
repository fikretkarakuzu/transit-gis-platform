using MapApp.API.Constants;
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
    public class AdminService : IAdminService
    {
        private readonly AppDbContext _context;
        private readonly ILogger<AdminService> _logger;

        // WKT okuma/yazma nesneleri thread-safe olduğu için servis ömrü boyunca tek instance kullanılır
        private readonly WKTReader _wktReader = new();
        private readonly WKTWriter _wktWriter = new();

        public AdminService(AppDbContext context, ILogger<AdminService> logger)
        {
            _context = context;
            _logger = logger;
        }

        public async Task<MapServiceResult<List<UserDto>>> GetUsersAsync()
        {
            var paged = await GetUsersPagedAsync(1, 1000);
            if (!paged.IsSuccess || paged.Data == null)
                return MapServiceResult<List<UserDto>>.Failure(paged.ErrorMessage ?? "Kullanıcı listesi alınamadı.", paged.StatusCode);

            return MapServiceResult<List<UserDto>>.Success(paged.Data.Items);
        }

        /// <summary>
        /// Sayfalanmış kullanıcı listesi — admin tablosu pagination desteği için.
        /// </summary>
        public async Task<MapServiceResult<PaginatedUsersResponse>> GetUsersPagedAsync(int page, int pageSize)
        {
            try
            {
                page = page < 1 ? 1 : page;
                pageSize = pageSize < 1 ? 10 : Math.Min(pageSize, 100);

                var query = _context.Users
                    .AsNoTracking()
                    .Where(u => !u.IsDeleted)
                    .Include(u => u.UserRoles)
                        .ThenInclude(ur => ur.Role)
                    .OrderBy(u => u.Id);

                var totalCount = await query.CountAsync();

                var users = await query
                    .Skip((page - 1) * pageSize)
                    .Take(pageSize)
                    .Select(u => new UserDto
                    {
                        Id = u.Id,
                        Username = u.Username,
                        Email = u.Email,
                        IsActive = u.IsActive,
                        RoleNames = u.UserRoles.Select(ur => ur.Role.Name).OrderBy(n => n).ToList()
                    })
                    .ToListAsync();

                var response = new PaginatedUsersResponse
                {
                    Items = users,
                    TotalCount = totalCount,
                    Page = page,
                    PageSize = pageSize,
                    TotalPages = totalCount == 0 ? 0 : (int)Math.Ceiling(totalCount / (double)pageSize)
                };

                return MapServiceResult<PaginatedUsersResponse>.Success(response);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Sayfalanmış kullanıcı listesi alınırken hata oluştu.");
                return MapServiceResult<PaginatedUsersResponse>.Failure("Kullanıcı listesi alınamadı.", 500);
            }
        }

        /// <summary>
        /// Dashboard kartları için toplam kullanıcı, aktif kullanıcı, rol ve çizim sayılarını hesaplar.
        /// </summary>
        public async Task<MapServiceResult<AdminMetricsDto>> GetMetricsAsync()
        {
            try
            {
                var totalUsers = await _context.Users.CountAsync(u => !u.IsDeleted);
                var activeUsers = await _context.Users.CountAsync(u => !u.IsDeleted && u.IsActive);
                var totalRoles = await _context.Roles.CountAsync(r => !r.IsDeleted);
                var totalPoints = await _context.Points.CountAsync(p => !p.IsDeleted);
                var totalLines = await _context.Lines.CountAsync(l => !l.IsDeleted);
                var totalPolygons = await _context.Polygons.CountAsync(p => !p.IsDeleted);
                var totalPois = await _context.Pois.CountAsync(p => !p.IsDeleted);

                var metrics = new AdminMetricsDto
                {
                    TotalUsers = totalUsers,
                    ActiveUsers = activeUsers,
                    TotalRoles = totalRoles,
                    TotalDrawings = totalPoints + totalLines + totalPolygons,
                    TotalPois = totalPois
                };

                return MapServiceResult<AdminMetricsDto>.Success(metrics);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Admin metrikleri hesaplanırken hata oluştu.");
                return MapServiceResult<AdminMetricsDto>.Failure("Sistem metrikleri alınamadı.", 500);
            }
        }

        /// <summary>
        /// Admin panelinden yeni kullanıcı oluşturur; parolayı hash'ler ve rol atar.
        /// </summary>
        public async Task<MapServiceResult<UserDto>> CreateUserAsync(CreateUserRequest request)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(request.Username))
                    return MapServiceResult<UserDto>.Failure("Kullanıcı adı boş olamaz.", 400);

                if (string.IsNullOrWhiteSpace(request.Password))
                    return MapServiceResult<UserDto>.Failure("Şifre boş olamaz.", 400);

                if (request.Password.Length < 6)
                    return MapServiceResult<UserDto>.Failure("Şifre en az 6 karakter olmalıdır.", 400);

                var username = request.Username.Trim();
                var email = (request.Email ?? string.Empty).Trim();

                if (await _context.Users.AnyAsync(u => u.Username == username && !u.IsDeleted))
                    return MapServiceResult<UserDto>.Failure("Bu kullanıcı adı zaten kullanılıyor.", 400);

                if (!string.IsNullOrEmpty(email) &&
                    await _context.Users.AnyAsync(u => u.Email == email && !u.IsDeleted))
                    return MapServiceResult<UserDto>.Failure("Bu e-posta adresi zaten kayıtlı.", 400);

                var roleId = request.RoleId ?? AppDbContext.DefaultUserRoleId;
                var roleExists = await _context.Roles.AnyAsync(r => r.Id == roleId && !r.IsDeleted);
                if (!roleExists)
                    return MapServiceResult<UserDto>.Failure("Geçersiz rol seçimi.", 400);

                var user = new User
                {
                    Username = username,
                    Email = email,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
                    IsActive = true,
                    IsDeleted = false,
                    CreatedAt = DateTime.UtcNow,
                    ModifiedDate = DateTime.UtcNow
                };

                user.UserRoles.Add(new UserRole { RoleId = roleId });

                _context.Users.Add(user);
                await _context.SaveChangesAsync();

                var roleName = await _context.Roles
                    .Where(r => r.Id == roleId)
                    .Select(r => r.Name)
                    .FirstAsync();

                var dto = new UserDto
                {
                    Id = user.Id,
                    Username = user.Username,
                    Email = user.Email,
                    IsActive = user.IsActive,
                    RoleNames = new List<string> { roleName }
                };

                return MapServiceResult<UserDto>.Success(dto, 201);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı oluşturulurken hata oluştu.");
                return MapServiceResult<UserDto>.Failure("Kullanıcı oluşturulamadı.", 500);
            }
        }

        /// <summary>
        /// Kullanıcının aktif/pasif durumunu tersine çevirir. Super Admin hesabı pasif yapılamaz.
        /// </summary>
        public async Task<MapServiceResult<UserDto>> ToggleUserStatusAsync(int userId)
        {
            try
            {
                if (userId == RbacConstants.SuperAdminUserId)
                    return MapServiceResult<UserDto>.Failure("Super Admin hesabının durumu değiştirilemez.", 400);

                var user = await _context.Users
                    .Include(u => u.UserRoles)
                        .ThenInclude(ur => ur.Role)
                    .FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted);

                if (user == null)
                    return MapServiceResult<UserDto>.Failure("Kullanıcı bulunamadı.", 404);

                user.IsActive = !user.IsActive;
                user.ModifiedDate = DateTime.UtcNow;
                await _context.SaveChangesAsync();

                return MapServiceResult<UserDto>.Success(new UserDto
                {
                    Id = user.Id,
                    Username = user.Username,
                    Email = user.Email,
                    IsActive = user.IsActive,
                    RoleNames = user.UserRoles.Select(ur => ur.Role.Name).OrderBy(n => n).ToList()
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı durumu değiştirilirken hata. UserId: {UserId}", userId);
                return MapServiceResult<UserDto>.Failure("Kullanıcı durumu güncellenemedi.", 500);
            }
        }

        /// <summary>
        /// Kullanıcıyı yumuşak siler (IsDeleted=true). Super Admin silinemez.
        /// </summary>
        public async Task<MapServiceResult<string>> SoftDeleteUserAsync(int userId)
        {
            try
            {
                if (userId == RbacConstants.SuperAdminUserId)
                    return MapServiceResult<string>.Failure("Super Admin hesabı silinemez.", 400);

                var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted);
                if (user == null)
                    return MapServiceResult<string>.Failure("Kullanıcı bulunamadı.", 404);

                user.IsDeleted = true;
                user.IsActive = false;
                user.ModifiedDate = DateTime.UtcNow;
                await _context.SaveChangesAsync();

                return MapServiceResult<string>.Success("Kullanıcı başarıyla silindi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı silinirken hata. UserId: {UserId}", userId);
                return MapServiceResult<string>.Failure("Kullanıcı silinemedi.", 500);
            }
        }

        public async Task<MapServiceResult<List<RoleDto>>> GetRolesAsync()
        {
            try
            {
                var roles = await _context.Roles
                    .AsNoTracking()
                    .Include(r => r.RolePermissions)
                    .OrderBy(r => r.Name)
                    .Select(r => new RoleDto
                    {
                        Id = r.Id,
                        Name = r.Name,
                        Description = r.Description,
                        PermissionIds = r.RolePermissions.Select(rp => rp.PermissionId).OrderBy(id => id).ToList()
                    })
                    .ToListAsync();

                return MapServiceResult<List<RoleDto>>.Success(roles);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Rol listesi alınırken hata oluştu.");
                return MapServiceResult<List<RoleDto>>.Failure("Rol listesi alınamadı.", 500);
            }
        }

        /// <summary>
        /// Yeni rol oluşturur ve seçilen yetkileri RolePermissions tablosuna yazar.
        /// </summary>
        public async Task<MapServiceResult<RoleDto>> CreateRoleAsync(UpsertRoleRequest request)
        {
            try
            {
                var validationError = ValidateUpsertRoleRequest(request);
                if (validationError != null)
                    return MapServiceResult<RoleDto>.Failure(validationError, 400);

                var trimmedName = request.Name.Trim();
                var nameExists = await _context.Roles.AnyAsync(r => r.Name.ToLower() == trimmedName.ToLower());
                if (nameExists)
                    return MapServiceResult<RoleDto>.Failure("Bu isimde bir rol zaten mevcut.", 400);

                var permissionIds = request.PermissionIds.Distinct().ToList();
                var permissionValidation = await ValidatePermissionIdsAsync(permissionIds);
                if (permissionValidation != null)
                    return MapServiceResult<RoleDto>.Failure(permissionValidation, 400);

                var role = new Role
                {
                    Name = trimmedName,
                    Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
                };

                _context.Roles.Add(role);
                await _context.SaveChangesAsync();

                foreach (var permissionId in permissionIds)
                {
                    _context.RolePermissions.Add(new RolePermission
                    {
                        RoleId = role.Id,
                        PermissionId = permissionId,
                    });
                }

                await _context.SaveChangesAsync();

                var dto = new RoleDto
                {
                    Id = role.Id,
                    Name = role.Name,
                    Description = role.Description,
                    PermissionIds = permissionIds.OrderBy(id => id).ToList(),
                };

                return MapServiceResult<RoleDto>.Success(dto, 201);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Rol oluşturulurken hata oluştu.");
                return MapServiceResult<RoleDto>.Failure("Rol oluşturulamadı.", 500);
            }
        }

        /// <summary>
        /// Mevcut rolü günceller. Sistem Yöneticisi (Id=1) için ad değiştirilemez ve mevcut yetkiler kaldırılamaz.
        /// </summary>
        public async Task<MapServiceResult<RoleDto>> UpdateRoleAsync(int roleId, UpsertRoleRequest request)
        {
            try
            {
                var role = await _context.Roles
                    .Include(r => r.RolePermissions)
                    .FirstOrDefaultAsync(r => r.Id == roleId);

                if (role == null)
                    return MapServiceResult<RoleDto>.Failure("Rol bulunamadı.", 404);

                var validationError = ValidateUpsertRoleRequest(request);
                if (validationError != null)
                    return MapServiceResult<RoleDto>.Failure(validationError, 400);

                var trimmedName = request.Name.Trim();
                var requestedPermissionIds = request.PermissionIds.Distinct().ToList();
                var permissionValidation = await ValidatePermissionIdsAsync(requestedPermissionIds);
                if (permissionValidation != null)
                    return MapServiceResult<RoleDto>.Failure(permissionValidation, 400);

                // Sistem Yöneticisi kilidi — ad sabit kalmalı, mevcut yetkiler silinemez
                if (roleId == RbacConstants.SystemAdminRoleId)
                {
                    if (!string.Equals(role.Name, trimmedName, StringComparison.Ordinal))
                    {
                        return MapServiceResult<RoleDto>.Failure(
                            "Sistem Yöneticisi rolünün adı değiştirilemez.", 400);
                    }

                    var currentPermissionIds = role.RolePermissions.Select(rp => rp.PermissionId).ToHashSet();
                    var removesExistingPermission = currentPermissionIds.Any(id => !requestedPermissionIds.Contains(id));
                    if (removesExistingPermission)
                    {
                        return MapServiceResult<RoleDto>.Failure(
                            "Sistem Yöneticisi rolünden mevcut yetkiler kaldırılamaz; yalnızca ek yetki eklenebilir.", 400);
                    }
                }
                else
                {
                    var duplicateName = await _context.Roles.AnyAsync(r =>
                        r.Id != roleId && r.Name.ToLower() == trimmedName.ToLower());
                    if (duplicateName)
                        return MapServiceResult<RoleDto>.Failure("Bu isimde başka bir rol zaten mevcut.", 400);

                    role.Name = trimmedName;
                }

                role.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();

                _context.RolePermissions.RemoveRange(role.RolePermissions);

                foreach (var permissionId in requestedPermissionIds)
                {
                    _context.RolePermissions.Add(new RolePermission
                    {
                        RoleId = role.Id,
                        PermissionId = permissionId,
                    });
                }

                await _context.SaveChangesAsync();

                var dto = new RoleDto
                {
                    Id = role.Id,
                    Name = role.Name,
                    Description = role.Description,
                    PermissionIds = requestedPermissionIds.OrderBy(id => id).ToList(),
                };

                return MapServiceResult<RoleDto>.Success(dto);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Rol güncellenirken hata oluştu. RoleId: {RoleId}", roleId);
                return MapServiceResult<RoleDto>.Failure("Rol güncellenemedi.", 500);
            }
        }

        /// <summary>
        /// Rolü siler. Sistem Yöneticisi ve Standart Kullanıcı rolleri korunur; ilişkili kayıtlar cascade ile silinir.
        /// </summary>
        public async Task<MapServiceResult<string>> DeleteRoleAsync(int roleId)
        {
            try
            {
                if (roleId == RbacConstants.SystemAdminRoleId)
                {
                    return MapServiceResult<string>.Failure(
                        "Sistem Yöneticisi rolü silinemez.", 400);
                }

                if (roleId == RbacConstants.DefaultUserRoleId)
                {
                    return MapServiceResult<string>.Failure(
                        "Standart Kullanıcı rolü silinemez.", 400);
                }

                if (roleId == RbacConstants.CbsAdminRoleId
                    || roleId == RbacConstants.CbsOperatorRoleId
                    || roleId == RbacConstants.CbsUserRoleId)
                {
                    return MapServiceResult<string>.Failure(
                        "CBS sistem rolleri (cbsadmin, cbsoperator, cbsuser) silinemez.", 400);
                }

                var role = await _context.Roles
                    .Include(r => r.RolePermissions)
                    .Include(r => r.UserRoles)
                    .FirstOrDefaultAsync(r => r.Id == roleId);

                if (role == null)
                    return MapServiceResult<string>.Failure("Rol bulunamadı.", 404);

                // UserRoles ve RolePermissions — AppDbContext'te DeleteBehavior.Cascade tanımlı
                _context.Roles.Remove(role);
                await _context.SaveChangesAsync();

                return MapServiceResult<string>.Success("Rol başarıyla silindi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Rol silinirken hata oluştu. RoleId: {RoleId}", roleId);
                return MapServiceResult<string>.Failure("Rol silinemedi.", 500);
            }
        }

        /// <summary>Rol oluşturma/güncelleme isteğinde zorunlu alanları doğrular.</summary>
        private static string? ValidateUpsertRoleRequest(UpsertRoleRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return "Rol adı boş olamaz.";

            if (request.Name.Trim().Length > 100)
                return "Rol adı en fazla 100 karakter olabilir.";

            return null;
        }

        /// <summary>Gönderilen yetki kimliklerinin veritabanında mevcut olduğunu doğrular.</summary>
        private async Task<string?> ValidatePermissionIdsAsync(List<int> permissionIds)
        {
            if (permissionIds.Count == 0)
                return null;

            var existingCount = await _context.Permissions.CountAsync(p => permissionIds.Contains(p.Id));
            if (existingCount != permissionIds.Count)
                return "Geçersiz yetki kimliği bulundu.";

            return null;
        }

        public async Task<MapServiceResult<List<PermissionDto>>> GetPermissionsAsync()
        {
            try
            {
                // Tüm yetkiler dinamik olarak DB'den okunur — seed'e yeni yetki eklendiğinde otomatik listelenir.
                // Coğrafi alan yetkileri (Boundary dolu) da aynı listede döner; WKT dönüşümü bellek içinde yapılır.
                var permissions = await _context.Permissions
                    .AsNoTracking()
                    .Where(p => p.IsActive)
                    .OrderBy(p => p.Id)
                    .ToListAsync();

                var dtos = permissions
                    .Select(p => new PermissionDto
                    {
                        Id = p.Id,
                        Name = p.Name,
                        Description = p.Description,
                        SystemName = p.SystemName,
                        IsSpatial = p.Boundary != null,
                        Wkt = p.Boundary != null ? _wktWriter.Write(p.Boundary) : null,
                        CreatedAt = p.CreatedAt
                    })
                    .ToList();

                return MapServiceResult<List<PermissionDto>>.Success(dtos);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Yetki listesi alınırken hata oluştu.");
                return MapServiceResult<List<PermissionDto>>.Failure("Yetki listesi alınamadı.", 500);
            }
        }

        public async Task<MapServiceResult<List<UserPermissionMatrixDto>>> GetUserPermissionsMatrixAsync(int userId)
        {
            try
            {
                var userExists = await _context.Users.AnyAsync(u => u.Id == userId && !u.IsDeleted);
                if (!userExists)
                    return MapServiceResult<List<UserPermissionMatrixDto>>.Failure("Kullanıcı bulunamadı.", 404);

                var allPermissions = await _context.Permissions.AsNoTracking().OrderBy(p => p.Id).ToListAsync();

                var userRoles = await _context.UserRoles
                    .AsNoTracking()
                    .Where(ur => ur.UserId == userId)
                    .Include(ur => ur.Role)
                        .ThenInclude(r => r.RolePermissions)
                    .ToListAsync();

                var directPermissionIds = await _context.UserPermissions
                    .AsNoTracking()
                    .Where(up => up.UserId == userId)
                    .Select(up => up.PermissionId)
                    .ToListAsync();

                var directSet = directPermissionIds.ToHashSet();
                var inheritedRoleNamesByPermission = new Dictionary<int, HashSet<string>>();

                foreach (var userRole in userRoles)
                {
                    foreach (var rolePermission in userRole.Role.RolePermissions)
                    {
                        if (!inheritedRoleNamesByPermission.TryGetValue(rolePermission.PermissionId, out var roleNames))
                        {
                            roleNames = new HashSet<string>();
                            inheritedRoleNamesByPermission[rolePermission.PermissionId] = roleNames;
                        }
                        roleNames.Add(userRole.Role.Name);
                    }
                }

                var matrix = allPermissions.Select(permission =>
                {
                    var hasRoleInheritance = inheritedRoleNamesByPermission.ContainsKey(permission.Id);
                    var hasDirectAccess = directSet.Contains(permission.Id);

                    return new UserPermissionMatrixDto
                    {
                        PermissionId = permission.Id,
                        PermissionName = permission.Name,
                        SystemName = permission.SystemName,
                        HasAccess = hasRoleInheritance || hasDirectAccess,
                        IsInheritedFromRole = hasRoleInheritance,
                        InheritedRoleNames = hasRoleInheritance
                            ? string.Join(", ", inheritedRoleNamesByPermission[permission.Id].OrderBy(n => n))
                            : string.Empty
                    };
                }).ToList();

                return MapServiceResult<List<UserPermissionMatrixDto>>.Success(matrix);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Yetki matrisi hesaplanırken hata oluştu. UserId: {UserId}", userId);
                return MapServiceResult<List<UserPermissionMatrixDto>>.Failure("Yetki matrisi hesaplanamadı.", 500);
            }
        }

        public async Task<MapServiceResult<string>> AssignRolesAsync(int userId, AssignRolesRequest request)
        {
            try
            {
                var user = await _context.Users.Include(u => u.UserRoles).FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted);
                if (user == null)
                    return MapServiceResult<string>.Failure("Kullanıcı bulunamadı.", 404);

                var requestedRoleIds = request.RoleIds.Distinct().ToList();

                if (requestedRoleIds.Count > 0)
                {
                    var existingRoleCount = await _context.Roles.CountAsync(r => requestedRoleIds.Contains(r.Id));
                    if (existingRoleCount != requestedRoleIds.Count)
                        return MapServiceResult<string>.Failure("Geçersiz rol kimliği bulundu.", 400);
                }

                // Super Admin kilidi — Id=1 kullanıcıdan Sistem Yöneticisi rolü kaldırılamaz
                if (userId == RbacConstants.SuperAdminUserId)
                {
                    var keepsSystemAdminRole = requestedRoleIds.Contains(RbacConstants.SystemAdminRoleId);
                    if (!keepsSystemAdminRole)
                    {
                        return MapServiceResult<string>.Failure(
                            "Super Admin hesabının yönetici rolü kaldırılamaz!", 400);
                    }
                }

                _context.UserRoles.RemoveRange(user.UserRoles);

                foreach (var roleId in requestedRoleIds)
                {
                    _context.UserRoles.Add(new UserRole { UserId = userId, RoleId = roleId });
                }

                user.ModifiedDate = DateTime.UtcNow;
                await _context.SaveChangesAsync();

                return MapServiceResult<string>.Success("Kullanıcı rolleri başarıyla güncellendi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Rol ataması sırasında hata oluştu. UserId: {UserId}", userId);
                return MapServiceResult<string>.Failure("Rol ataması yapılamadı.", 500);
            }
        }

        public async Task<MapServiceResult<string>> AssignPermissionsAsync(int userId, AssignPermissionsRequest request)
        {
            try
            {
                var user = await _context.Users.Include(u => u.UserPermissions).FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted);
                if (user == null)
                    return MapServiceResult<string>.Failure("Kullanıcı bulunamadı.", 404);

                var requestedPermissionIds = request.PermissionIds.Distinct().ToList();

                if (requestedPermissionIds.Count > 0)
                {
                    var existingPermissionCount = await _context.Permissions.CountAsync(p => requestedPermissionIds.Contains(p.Id));
                    if (existingPermissionCount != requestedPermissionIds.Count)
                        return MapServiceResult<string>.Failure("Geçersiz yetki kimliği bulundu.", 400);
                }

                _context.UserPermissions.RemoveRange(user.UserPermissions);

                foreach (var permissionId in requestedPermissionIds)
                {
                    _context.UserPermissions.Add(new UserPermission { UserId = userId, PermissionId = permissionId });
                }

                user.ModifiedDate = DateTime.UtcNow;
                await _context.SaveChangesAsync();

                return MapServiceResult<string>.Success("Kullanıcı özel yetkileri başarıyla güncellendi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Özel yetki ataması sırasında hata oluştu. UserId: {UserId}", userId);
                return MapServiceResult<string>.Failure("Özel yetki ataması yapılamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<bool> UserHasPermissionAsync(int userId, string systemName)
        {
            if (userId <= 0 || string.IsNullOrWhiteSpace(systemName))
                return false;

            var permissionIdsFromRoles = await _context.UserRoles
                .AsNoTracking()
                .Where(ur => ur.UserId == userId)
                .SelectMany(ur => ur.Role.RolePermissions.Select(rp => rp.PermissionId))
                .ToListAsync();

            var directPermissionIds = await _context.UserPermissions
                .AsNoTracking()
                .Where(up => up.UserId == userId)
                .Select(up => up.PermissionId)
                .ToListAsync();

            var allPermissionIds = permissionIdsFromRoles
                .Concat(directPermissionIds)
                .Distinct()
                .ToList();

            if (allPermissionIds.Count == 0)
                return false;

            return await _context.Permissions
                .AsNoTracking()
                .AnyAsync(p => allPermissionIds.Contains(p.Id) && p.SystemName == systemName);
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<string>>> GetUserPermissionSystemNamesAsync(int userId)
        {
            try
            {
                var userExists = await _context.Users.AnyAsync(u => u.Id == userId && !u.IsDeleted);
                if (!userExists)
                    return MapServiceResult<List<string>>.Failure("Kullanıcı bulunamadı.", 404);

                var matrix = await GetUserPermissionsMatrixAsync(userId);
                if (!matrix.IsSuccess || matrix.Data == null)
                    return MapServiceResult<List<string>>.Failure(matrix.ErrorMessage ?? "Yetkiler alınamadı.", matrix.StatusCode);

                var systemNames = matrix.Data
                    .Where(row => row.HasAccess)
                    .Select(row => row.SystemName)
                    .Distinct()
                    .OrderBy(name => name)
                    .ToList();

                return MapServiceResult<List<string>>.Success(systemNames);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı yetki adları alınırken hata. UserId: {UserId}", userId);
                return MapServiceResult<List<string>>.Failure("Yetki listesi alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<string>>> GetUserRoleNamesAsync(int userId)
        {
            try
            {
                var userExists = await _context.Users.AnyAsync(u => u.Id == userId && !u.IsDeleted);
                if (!userExists)
                    return MapServiceResult<List<string>>.Failure("Kullanıcı bulunamadı.", 404);

                var names = await _context.UserRoles
                    .AsNoTracking()
                    .Where(ur => ur.UserId == userId)
                    .Select(ur => ur.Role.Name)
                    .OrderBy(n => n)
                    .ToListAsync();

                return MapServiceResult<List<string>>.Success(names);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı rol adları alınırken hata. UserId: {UserId}", userId);
                return MapServiceResult<List<string>>.Failure("Rol listesi alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<PermissionDto>>> GetUserBoundariesAsync(int userId)
        {
            try
            {
                var userExists = await _context.Users.AnyAsync(u => u.Id == userId && !u.IsDeleted);
                if (!userExists)
                    return MapServiceResult<List<PermissionDto>>.Failure("Kullanıcı bulunamadı.", 404);

                // Kullanıcının etkin (rol mirası + özel) yetki sistem adları
                var namesResult = await GetUserPermissionSystemNamesAsync(userId);
                if (!namesResult.IsSuccess || namesResult.Data == null)
                    return MapServiceResult<List<PermissionDto>>.Failure(namesResult.ErrorMessage ?? "Yetkiler alınamadı.", namesResult.StatusCode);

                var grantedNames = namesResult.Data.ToHashSet();
                var hasBypass = grantedNames.Contains(RbacConstants.MapGeofenceBypass);

                // Sınır poligonu olan tüm coğrafi alan yetkileri
                var areas = await _context.Permissions
                    .AsNoTracking()
                    .Where(p => p.Boundary != null)
                    .OrderBy(p => p.Name)
                    .ToListAsync();

                // Bypass yetkisi tüm sınırlara erişim sağlar; aksi halde yalnızca kullanıcıya atanmış alanlar
                var accessible = hasBypass
                    ? areas
                    : areas.Where(p => grantedNames.Contains(p.SystemName)).ToList();

                var dtos = accessible
                    .Select(p => new PermissionDto
                    {
                        Id = p.Id,
                        Name = p.Name,
                        Description = p.Description,
                        SystemName = p.SystemName,
                        IsSpatial = true,
                        Wkt = p.Boundary != null ? _wktWriter.Write(p.Boundary) : null,
                        CreatedAt = p.CreatedAt
                    })
                    .ToList();

                return MapServiceResult<List<PermissionDto>>.Success(dtos);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Kullanıcı alan sınırları alınırken hata. UserId: {UserId}", userId);
                return MapServiceResult<List<PermissionDto>>.Failure("Alan sınırları alınamadı.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<List<PermissionDto>>> GetSpatialPermissionsAsync()
        {
            try
            {
                var areas = await _context.Permissions
                    .AsNoTracking()
                    .Where(p => p.Boundary != null)
                    .OrderByDescending(p => p.CreatedAt)
                    .ThenByDescending(p => p.Id)
                    .ToListAsync();

                var dtos = areas
                    .Select(p => new PermissionDto
                    {
                        Id = p.Id,
                        Name = p.Name,
                        Description = p.Description,
                        SystemName = p.SystemName,
                        IsSpatial = true,
                        Wkt = p.Boundary != null ? _wktWriter.Write(p.Boundary) : null,
                        CreatedAt = p.CreatedAt
                    })
                    .ToList();

                return MapServiceResult<List<PermissionDto>>.Success(dtos);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Coğrafi alan yetkileri listelenirken hata oluştu.");
                return MapServiceResult<List<PermissionDto>>.Failure("Alan yetkileri listelenemedi.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<PermissionDto>> CreateSpatialPermissionAsync(CreateSpatialPermissionRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return MapServiceResult<PermissionDto>.Failure("Alan adı boş olamaz.", 400);

            if (string.IsNullOrWhiteSpace(request.Wkt))
                return MapServiceResult<PermissionDto>.Failure("WKT verisi boş olamaz.", 400);

            try
            {
                var geometry = _wktReader.Read(request.Wkt);
                geometry.SRID = 4326;

                // Yalnızca alan (poligon) geometrileri alan yetkisi olarak kaydedilebilir
                if (geometry is not (Polygon or MultiPolygon))
                    return MapServiceResult<PermissionDto>.Failure(
                        "Alan yetkisi yalnızca poligon (Polygon) geometrisi olabilir.", 400);

                var name = request.Name.Trim();

                // Benzersiz SystemName üret: map.region.<slug> (çakışırsa sonuna sayı eklenir)
                var systemName = await GenerateUniqueRegionSystemNameAsync(name);

                // HiLo çakışmasını önlemek için Id manuel atanır (seed'li 1–18 kimlikleriyle çakışmaz)
                var maxId = await _context.Permissions
                    .IgnoreQueryFilters()
                    .MaxAsync(p => (int?)p.Id) ?? 0;

                var permission = new Permission
                {
                    Id = maxId + 1,
                    Name = name,
                    Description = $"{name} coğrafi çalışma alanı (harita üzerinden tanımlandı).",
                    SystemName = systemName,
                    Boundary = geometry,
                    IsActive = true,
                    IsDeleted = false,
                    CreatedAt = DateTime.UtcNow
                };

                _context.Permissions.Add(permission);
                await _context.SaveChangesAsync();

                _logger.LogInformation(
                    "Yeni coğrafi alan yetkisi kaydedildi. Id: {Id}, Ad: {Name}, SystemName: {SystemName}",
                    permission.Id, permission.Name, permission.SystemName);

                return MapServiceResult<PermissionDto>.Success(new PermissionDto
                {
                    Id = permission.Id,
                    Name = permission.Name,
                    Description = permission.Description,
                    SystemName = permission.SystemName,
                    IsSpatial = true,
                    Wkt = _wktWriter.Write(permission.Boundary!),
                    CreatedAt = permission.CreatedAt
                }, 201);
            }
            catch (ParseException ex)
            {
                _logger.LogError(ex, "Alan yetkisi WKT parse hatası. WKT: {Wkt}", request.Wkt);
                return MapServiceResult<PermissionDto>.Failure("Geçersiz WKT formatı.", 400);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Coğrafi alan yetkisi kaydedilirken hata oluştu.");
                return MapServiceResult<PermissionDto>.Failure("Alan yetkisi kaydedilemedi.", 500);
            }
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<string>> DeleteSpatialPermissionAsync(int id)
        {
            if (id <= 0)
                return MapServiceResult<string>.Failure("Geçerli bir yetki kimliği gönderilmelidir.", 400);

            try
            {
                var permission = await _context.Permissions
                    .Include(p => p.RolePermissions)
                    .Include(p => p.UserPermissions)
                    .FirstOrDefaultAsync(p => p.Id == id);

                if (permission == null)
                    return MapServiceResult<string>.Failure("Alan yetkisi bulunamadı.", 404);

                // Yalnızca coğrafi alan yetkileri (sınır poligonu olanlar) bu uçtan silinebilir;
                // çekirdek sistem yetkileri korunur.
                if (permission.Boundary == null)
                    return MapServiceResult<string>.Failure(
                        "Bu yetki bir coğrafi alan yetkisi değil ve buradan silinemez.", 400);

                // Rol ve kullanıcı atamalarını temizle, ardından yetkiyi kalıcı olarak kaldır
                _context.RolePermissions.RemoveRange(permission.RolePermissions);
                _context.UserPermissions.RemoveRange(permission.UserPermissions);
                _context.Permissions.Remove(permission);
                await _context.SaveChangesAsync();

                _logger.LogInformation("Coğrafi alan yetkisi silindi. Id: {Id}", id);

                return MapServiceResult<string>.Success("Alan yetkisi başarıyla silindi.");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Coğrafi alan yetkisi silinirken hata oluştu. Id: {Id}", id);
                return MapServiceResult<string>.Failure("Alan yetkisi silinemedi.", 500);
            }
        }

        /// <summary>
        /// Alan adından benzersiz bir "map.region.&lt;slug&gt;" sistem adı üretir.
        /// Türkçe karakterler sadeleştirilir; çakışma olursa sonuna artan sayı eklenir.
        /// </summary>
        private async Task<string> GenerateUniqueRegionSystemNameAsync(string name)
        {
            var slug = Slugify(name);
            if (string.IsNullOrEmpty(slug))
                slug = "alan";

            var baseSystemName = $"map.region.{slug}";

            // Benzersizlik kontrolünde soft-delete edilmiş kayıtlar da dahil edilir (unique index tüm satırları kapsar)
            var existing = await _context.Permissions
                .IgnoreQueryFilters()
                .Where(p => p.SystemName == baseSystemName || p.SystemName.StartsWith(baseSystemName + "_"))
                .Select(p => p.SystemName)
                .ToListAsync();

            if (!existing.Contains(baseSystemName))
                return baseSystemName;

            var suffix = 2;
            while (existing.Contains($"{baseSystemName}_{suffix}"))
                suffix++;

            return $"{baseSystemName}_{suffix}";
        }

        /// <summary>Türkçe karakterleri sadeleştirip küçük harfli, güvenli bir slug üretir.</summary>
        private static string Slugify(string value)
        {
            var lowered = value.Trim().ToLowerInvariant()
                .Replace('ç', 'c').Replace('ğ', 'g').Replace('ı', 'i')
                .Replace('ö', 'o').Replace('ş', 's').Replace('ü', 'u')
                .Replace('â', 'a').Replace('î', 'i').Replace('û', 'u');

            var chars = lowered.Select(ch => char.IsLetterOrDigit(ch) ? ch : '_').ToArray();
            var slug = new string(chars);

            // Ardışık alt çizgileri teke indir ve baştaki/sondaki alt çizgileri kırp
            while (slug.Contains("__"))
                slug = slug.Replace("__", "_");

            return slug.Trim('_');
        }

        /// <inheritdoc />
        public async Task<MapServiceResult<SystemLogsResponse>> GetSystemLogsAsync()
        {
            try
            {
                var logs = await _context.SystemLogs
                    .AsNoTracking()
                    .OrderByDescending(l => l.CreatedAt)
                    .ThenByDescending(l => l.Id)
                    .Select(l => new SystemLogDto
                    {
                        Id = l.Id,
                        ActionType = l.ActionType,
                        ActionName = l.ActionName,
                        Username = l.Username,
                        GeometryName = l.GeometryName,
                        Coordinates = l.Coordinates,
                        ColorCode = l.ColorCode,
                        CreatedAt = l.CreatedAt,
                    })
                    .ToListAsync();

                return MapServiceResult<SystemLogsResponse>.Success(new SystemLogsResponse
                {
                    Logs = logs,
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Sistem logları listelenirken hata oluştu.");
                return MapServiceResult<SystemLogsResponse>.Failure("Sistem logları alınırken bir hata oluştu.", 500);
            }
        }

        /// <inheritdoc />
        public async Task AddSystemLogAsync(SystemLog log)
        {
            try
            {
                if (log.CreatedAt == default)
                    log.CreatedAt = DateTime.UtcNow;

                _context.SystemLogs.Add(log);
                await _context.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                _logger.LogWarning(
                    ex,
                    "Sistem logu yazılamadı. ActionName: {ActionName}, Username: {Username}",
                    log.ActionName,
                    log.Username);
            }
        }

        /// <summary>
        /// Point, Line ve Polygon tablolarından tüm kayıtları (soft-delete dahil) birleştirir.
        /// </summary>
        public async Task<MapServiceResult<List<DrawingDto>>> GetAllDrawingsAsync()
        {
            try
            {
                var points = await _context.Points
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .Include(p => p.User)
                    .ToListAsync();

                var lines = await _context.Lines
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .Include(l => l.User)
                    .ToListAsync();

                var polygons = await _context.Polygons
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .Include(p => p.User)
                    .ToListAsync();

                var pois = await _context.Pois
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .Include(p => p.User)
                    .ToListAsync();

                var drawings = new List<DrawingDto>(points.Count + lines.Count + polygons.Count + pois.Count);

                drawings.AddRange(points.Select(p => new DrawingDto
                {
                    Id = p.Id,
                    GeometryType = "Nokta",
                    OwnerName = p.User?.Username ?? "—",
                    CreatedAt = p.CreatedAt,
                    IsDeleted = p.IsDeleted,
                    GeometryName = p.Name,
                    Coordinates = SystemLogHelper.SerializeCoordinates(p.Geom),
                    ColorCode = p.Color,
                }));

                drawings.AddRange(lines.Select(l => new DrawingDto
                {
                    Id = l.Id,
                    GeometryType = "Çizgi",
                    OwnerName = l.User?.Username ?? "—",
                    CreatedAt = l.CreatedAt,
                    IsDeleted = l.IsDeleted,
                    GeometryName = l.Name,
                    Coordinates = SystemLogHelper.SerializeCoordinates(l.Geom),
                    ColorCode = l.Color,
                }));

                drawings.AddRange(polygons.Select(p => new DrawingDto
                {
                    Id = p.Id,
                    GeometryType = "Poligon",
                    OwnerName = p.User?.Username ?? "—",
                    CreatedAt = p.CreatedAt,
                    IsDeleted = p.IsDeleted,
                    GeometryName = p.Name,
                    Coordinates = SystemLogHelper.SerializeCoordinates(p.Geom),
                    ColorCode = p.Color,
                }));

                drawings.AddRange(pois.Select(p => new DrawingDto
                {
                    Id = p.Id,
                    GeometryType = "POI",
                    OwnerName = p.User?.Username ?? "—",
                    CreatedAt = p.CreatedAt,
                    IsDeleted = p.IsDeleted,
                    GeometryName = p.Name,
                    Coordinates = SystemLogHelper.SerializeCoordinates(p.Geom),
                    ColorCode = "#000000",
                }));

                var ordered = drawings
                    .OrderByDescending(d => d.CreatedAt)
                    .ToList();

                return MapServiceResult<List<DrawingDto>>.Success(ordered);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Tüm çizimler listelenirken hata oluştu.");
                return MapServiceResult<List<DrawingDto>>.Failure("Çizim listesi alınamadı.", 500);
            }
        }
    }
}
