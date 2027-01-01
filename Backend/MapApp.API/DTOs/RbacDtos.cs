namespace MapApp.API.DTOs
{
    public class UserDto
    {
        public int Id { get; set; }
        public string Username { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public bool IsActive { get; set; }
        public List<string> RoleNames { get; set; } = new();
    }

    /// <summary>Sayfalanmış kullanıcı listesi yanıtı — admin paneli tablosu için.</summary>
    public class PaginatedUsersResponse
    {
        public List<UserDto> Items { get; set; } = new();
        public int TotalCount { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
        public int TotalPages { get; set; }
    }

    /// <summary>Admin dashboard istatistik kartları için sistem metrikleri.</summary>
    public class AdminMetricsDto
    {
        /// <summary>Soft-delete edilmemiş toplam kullanıcı sayısı.</summary>
        public int TotalUsers { get; set; }

        /// <summary>Aktif (IsActive=true) kullanıcı sayısı.</summary>
        public int ActiveUsers { get; set; }

        /// <summary>Sistemdeki toplam rol sayısı.</summary>
        public int TotalRoles { get; set; }

        /// <summary>Haritadaki toplam çizim (nokta + çizgi + poligon) sayısı.</summary>
        public int TotalDrawings { get; set; }

        /// <summary>Sistemdeki toplam POI (Point of Interest) sayısı.</summary>
        public int TotalPois { get; set; }
    }

    /// <summary>Admin panelinden yeni kullanıcı oluşturma isteği.</summary>
    public class CreateUserRequest
    {
        /// <summary>Kullanıcı adı (giriş için benzersiz tanımlayıcı).</summary>
        public string Username { get; set; } = string.Empty;

        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;

        /// <summary>Atanacak rol kimliği; boşsa varsayılan Standart Kullanıcı rolü kullanılır.</summary>
        public int? RoleId { get; set; }
    }

    public class RoleDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }

        /// <summary>Bu role bağlı yetki kimlikleri — modalda rol değişince miras hesabı için kullanılır.</summary>
        public List<int> PermissionIds { get; set; } = new();
    }

    public class PermissionDto
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string SystemName { get; set; } = string.Empty;

        /// <summary>Yetki bir coğrafi alan yetkisi mi (sınır poligonu var mı)?</summary>
        public bool IsSpatial { get; set; }

        /// <summary>Coğrafi alan yetkisiyse sınır poligonunun WKT gösterimi; aksi halde null.</summary>
        public string? Wkt { get; set; }

        /// <summary>Kaydın oluşturulma UTC zaman damgası.</summary>
        public DateTime CreatedAt { get; set; }
    }

    public class UserPermissionMatrixDto
    {
        public int PermissionId { get; set; }
        public string PermissionName { get; set; } = string.Empty;
        public string SystemName { get; set; } = string.Empty;
        public bool HasAccess { get; set; }
        public bool IsInheritedFromRole { get; set; }
        public string InheritedRoleNames { get; set; } = string.Empty;
    }

    public class AssignRolesRequest
    {
        public List<int> RoleIds { get; set; } = new();
    }

    public class AssignPermissionsRequest
    {
        public List<int> PermissionIds { get; set; } = new();
    }

    /// <summary>Rol oluşturma ve güncelleme isteği — ad, açıklama ve yetki kimlikleri.</summary>
    public class UpsertRoleRequest
    {
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public List<int> PermissionIds { get; set; } = new();
    }

    /// <summary>WKT formatında yeni coğrafi alan yetkisi oluşturma isteği.</summary>
    public class CreateSpatialPermissionRequest
    {
        /// <summary>Alanın görünen adı (ör. "Ankara Sınırı").</summary>
        public string Name { get; set; } = string.Empty;

        /// <summary>Poligon sınırının WKT gösterimi (EPSG:4326).</summary>
        public string Wkt { get; set; } = string.Empty;
    }
}
