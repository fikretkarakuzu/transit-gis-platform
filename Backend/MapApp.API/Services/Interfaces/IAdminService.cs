using MapApp.API.DTOs;
using MapApp.API.Models.Entities;
using MapApp.API.Services;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>
    /// Admin paneli iş mantığı — kullanıcı/rol/yetki yönetimi ve sistem metrikleri.
    /// </summary>
    public interface IAdminService
    {
        /// <summary>Tüm kullanıcıları listeler (geriye dönük uyumluluk).</summary>
        Task<MapServiceResult<List<UserDto>>> GetUsersAsync();

        /// <summary>Sayfalanmış kullanıcı listesi döner.</summary>
        Task<MapServiceResult<PaginatedUsersResponse>> GetUsersPagedAsync(int page, int pageSize);

        /// <summary>Dashboard istatistik kartları için sistem metriklerini hesaplar.</summary>
        Task<MapServiceResult<AdminMetricsDto>> GetMetricsAsync();

        /// <summary>Yeni kullanıcı oluşturur ve seçilen (veya varsayılan) rolü atar.</summary>
        Task<MapServiceResult<UserDto>> CreateUserAsync(CreateUserRequest request);

        /// <summary>Kullanıcının IsActive durumunu tersine çevirir (Aktif ↔ Pasif).</summary>
        Task<MapServiceResult<UserDto>> ToggleUserStatusAsync(int userId);

        /// <summary>Kullanıcıyı yumuşak siler (IsDeleted=true).</summary>
        Task<MapServiceResult<string>> SoftDeleteUserAsync(int userId);

        Task<MapServiceResult<List<RoleDto>>> GetRolesAsync();
        Task<MapServiceResult<RoleDto>> CreateRoleAsync(UpsertRoleRequest request);
        Task<MapServiceResult<RoleDto>> UpdateRoleAsync(int roleId, UpsertRoleRequest request);
        Task<MapServiceResult<string>> DeleteRoleAsync(int roleId);
        Task<MapServiceResult<List<PermissionDto>>> GetPermissionsAsync();
        Task<MapServiceResult<List<UserPermissionMatrixDto>>> GetUserPermissionsMatrixAsync(int userId);
        Task<MapServiceResult<string>> AssignRolesAsync(int userId, AssignRolesRequest request);
        Task<MapServiceResult<string>> AssignPermissionsAsync(int userId, AssignPermissionsRequest request);

        /// <summary>Kullanıcının belirtilen sistem yetkisine sahip olup olmadığını kontrol eder (rol + özel yetki).</summary>
        Task<bool> UserHasPermissionAsync(int userId, string systemName);

        /// <summary>Kullanıcının sahip olduğu tüm yetki sistem adlarını döner.</summary>
        Task<MapServiceResult<List<string>>> GetUserPermissionSystemNamesAsync(int userId);

        /// <summary>Kullanıcının atanmış rol adlarını döner (admin kullanıcı listesine ihtiyaç duyulmaz).</summary>
        Task<MapServiceResult<List<string>>> GetUserRoleNamesAsync(int userId);

        /// <summary>
        /// Kullanıcının erişim yetkisi olan coğrafi alan sınırlarını (Boundary poligonu olan
        /// Permission kayıtları) WKT ile döner. Geofence bypass yetkisi varsa tüm sınırlar döner.
        /// </summary>
        Task<MapServiceResult<List<PermissionDto>>> GetUserBoundariesAsync(int userId);

        // --- Coğrafi alan yetkileri (Alan Yetkileri) ---

        /// <summary>Kayıtlı coğrafi alan yetkilerini (sınır poligonu olan Permission kayıtları) listeler.</summary>
        Task<MapServiceResult<List<PermissionDto>>> GetSpatialPermissionsAsync();

        /// <summary>
        /// WKT formatında gelen yeni bir alanı doğrudan ana Permissions tablosuna
        /// (map.region.* SystemName + Boundary poligonu ile) yetki olarak kaydeder.
        /// </summary>
        Task<MapServiceResult<PermissionDto>> CreateSpatialPermissionAsync(CreateSpatialPermissionRequest request);

        /// <summary>Belirtilen coğrafi alan yetkisini (Permission) siler.</summary>
        Task<MapServiceResult<string>> DeleteSpatialPermissionAsync(int id);

        /// <summary>Sistem loglarını en yeni kayıt üstte olacak şekilde listeler.</summary>
        Task<MapServiceResult<SystemLogsResponse>> GetSystemLogsAsync();

        /// <summary>Sistem aktivite logu yazar; hata durumunda ana işlemi etkilemez.</summary>
        Task AddSystemLogAsync(SystemLog log);

        /// <summary>Tüm geometri tablolarından (soft-delete dahil) birleşik çizim listesi döner.</summary>
        Task<MapServiceResult<List<DrawingDto>>> GetAllDrawingsAsync();
    }
}
