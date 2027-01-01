namespace MapApp.API.Constants
{
    /// <summary>
    /// RBAC sabitleri — Super Admin koruması ve granüler yetki sistem adları merkezi olarak tanımlanır.
    /// Yetki string'leri permissions tablosundaki SystemName değerleriyle birebir eşleşmelidir.
    /// </summary>
    public static class RbacConstants
    {
        /// <summary>Super Admin kullanıcı kimliği — bu hesabın yönetici rolü kaldırılamaz.</summary>
        public const int SuperAdminUserId = 1;

        /// <summary>Sistem Yöneticisi rol kimliği (tohum verisi).</summary>
        public const int SystemAdminRoleId = 1;

        /// <summary>Standart Kullanıcı rol kimliği — silinemez sistem rolü.</summary>
        public const int DefaultUserRoleId = 2;

        /// <summary>CBS Yönetici rol kimliği (tohum verisi) — düşük Id'ler uygulama tarafında kullanıldığı için 10+.</summary>
        public const int CbsAdminRoleId = 10;

        /// <summary>CBS Operatör rol kimliği (tohum verisi).</summary>
        public const int CbsOperatorRoleId = 11;

        /// <summary>CBS Kullanıcı rol kimliği — şimdilik pasif/işlevsiz.</summary>
        public const int CbsUserRoleId = 12;

        /// <summary>Sistem Yöneticisi rol görünen adı.</summary>
        public const string SystemAdminRoleName = "Sistem Yöneticisi";

        public const string CbsAdminRoleName = "cbsadmin";
        public const string CbsOperatorRoleName = "cbsoperator";
        public const string CbsUserRoleName = "cbsuser";

        /// <summary>
        /// CBS / harita yazma uç noktaları için ortak [Authorize(Roles = ...)] değeri.
        /// </summary>
        public const string CbsWriteRoles =
            $"{CbsAdminRoleName},{CbsOperatorRoleName},{SystemAdminRoleName}";

        /// <summary>
        /// Yönetim uç noktaları (/api/admin) için ortak [Authorize(Roles = ...)] değeri.
        /// </summary>
        public const string AdminRoles = $"{CbsAdminRoleName},{SystemAdminRoleName}";

        // --- Harita görüntüleme yetkileri (geometri tipine göre) ---

        public const string MapViewPoint = "map.view_point";
        public const string MapViewLine = "map.view_line";
        public const string MapViewPolygon = "map.view_polygon";

        // --- Harita çizim yetkileri ---

        public const string MapDrawPoint = "map.draw_point";
        public const string MapDrawLine = "map.draw_line";
        public const string MapDrawPolygon = "map.draw_polygon";

        // --- Harita düzenleme ve silme ---

        public const string MapEditGeometry = "map.edit_geometry";
        public const string MapEditAttributes = "map.edit_attributes";
        public const string MapDeleteFeature = "map.delete_feature";
        public const string MapGeofenceBypass = "map.geofence.bypass";

        // --- Uygulama panelleri ---

        public const string MapArchiveView = "map.archive.view";
        public const string SystemSettingsView = "system.settings.view";

        // --- Kullanıcı yönetimi ---

        public const string AdminUsersView = "admin.users.view";
        public const string AdminUsersCreate = "admin.users.create";
        public const string AdminUsersEdit = "admin.users.edit";

        // --- Rol ve yönetim paneli ---

        public const string AdminRolesView = "admin.roles.view";
        public const string AdminRolesManage = "admin.roles.manage";
        public const string AdminDashboardView = "admin.dashboard.view";

        // --- POI (Point of Interest) ---

        public const string PoiView = "poi.view";
        public const string PoiCreate = "poi.create";
        public const string PoiEdit = "poi.edit";
        public const string PoiDelete = "poi.delete";
        public const string PoiCategoryManage = "poi.category.manage";

        // NOT: Statik coğrafi bölge yetkileri (map.region.*) kaldırıldı.
        // Coğrafi çalışma alanları artık spatial_permissions tablosunda dinamik olarak yönetilir.

        /// <summary>
        /// OpenLayers / WKT geometri tipini gerekli harita çizim yetkisine çevirir.
        /// </summary>
        public static string? GetDrawPermissionForGeometryType(string geometryType) => geometryType switch
        {
            "Point" => MapDrawPoint,
            "LineString" => MapDrawLine,
            "Polygon" => MapDrawPolygon,
            _ => null
        };

        /// <summary>
        /// Geometri tipini görüntüleme yetkisine çevirir.
        /// </summary>
        public static string? GetViewPermissionForGeometryType(string geometryType) => geometryType switch
        {
            "Point" => MapViewPoint,
            "LineString" => MapViewLine,
            "Polygon" => MapViewPolygon,
            _ => null
        };

        /// <summary>
        /// Geriye dönük uyumluluk: çizim yetkisi eşlemesi.
        /// </summary>
        public static string? GetPermissionForGeometryType(string geometryType) =>
            GetDrawPermissionForGeometryType(geometryType);
    }
}
