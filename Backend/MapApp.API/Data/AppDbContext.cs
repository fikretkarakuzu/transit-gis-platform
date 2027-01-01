using MapApp.API.Models;
using MapApp.API.Models.Common;
using MapApp.API.Models.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace MapApp.API.Data
{
    /// <summary>
    /// Uygulamanın Entity Framework Core veritabanı bağlamı.
    /// Kullanıcı, geometri ve RBAC (rol-yetki) entity'lerinin DbSet tanımları,
    /// PostgreSQL sequence tabanlı kimlik üretimi, global soft-delete filtresi
    /// ve Fluent API sütun eşlemeleri burada merkezi olarak yönetilir.
    /// </summary>
    public class AppDbContext : DbContext
    {
        /// <summary>
        /// Tohum (seed) verilerinde kullanılan sabit UTC zaman damgası.
        /// Migration tekrarlanabilirliği için tüm seed kayıtlarında aynı değer kullanılır.
        /// </summary>
        private static readonly DateTime SeedAnchorDate = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        /// <summary>
        /// Statik tohum yetkileri (1–18) + POI yetkileri (100–104).
        /// 19+ aralığı dinamik coğrafi alan yetkileri (map.region.*) için saklıdır.
        /// </summary>
        private static readonly int[] SeedPermissionIds =
            Enumerable.Range(1, 18).Concat(new[] { 100, 101, 102, 103, 104 }).ToArray();

        /// <summary>
        /// Standart Kullanıcı rolüne atanacak temel harita yetkileri:
        /// görüntüleme (1–3), nokta/çizgi çizme (4–5), arşiv paneli (11), ayarlar (12).
        /// </summary>
        private static readonly int[] StandardUserPermissionIds = { 1, 2, 3, 4, 5, 11, 12 };

        /// <summary>
        /// cbsoperator — harita görüntüleme + POI CRUD (kategori yönetimi hariç).
        /// </summary>
        private static readonly int[] CbsOperatorPermissionIds = { 1, 2, 3, 100, 101, 102, 103 };

        /// <summary>Yeni kayıt olan kullanıcılara otomatik atanacak varsayılan rol kimliği.</summary>
        public const int DefaultUserRoleId = 2;

        /// <summary>
        /// Tohum Super Admin hesabı için BCrypt hash yer tutucusu (HasData sabit değer gerektirir).
        /// Rastgele üretilip saklanmayan bir paroladan türetilmiştir; bu hash ile giriş yapılamaz.
        /// Gerçek parola kurulumda atanır — bkz. README "Set the admin password".
        /// </summary>
        private const string DefaultAdminPasswordHash =
            "$2a$11$mzVZW1nbEUKzN5fFD3vWNeSaHwBgk.0z.SdHFiM1n4ggNVkuIAS/K";

        public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

        // --- Temel entity DbSet'leri ---

        /// <summary>Sistem kullanıcıları tablosu.</summary>
        public DbSet<User> Users { get; set; }

        /// <summary>Harita nokta geometrileri tablosu.</summary>
        public DbSet<PointData> Points { get; set; }

        /// <summary>Harita çizgi geometrileri tablosu.</summary>
        public DbSet<LineData> Lines { get; set; }

        /// <summary>Harita poligon geometrileri tablosu.</summary>
        public DbSet<PolygonData> Polygons { get; set; }

        // --- RBAC entity DbSet'leri ---

        /// <summary>Rol tanımları tablosu (Admin, Editör vb.).</summary>
        public DbSet<Role> Roles { get; set; }

        /// <summary>Atomik yetki tanımları tablosu (map.draw_point, admin.users.edit vb.).</summary>
        public DbSet<Permission> Permissions { get; set; }

        /// <summary>Kullanıcı-Rol Çoka-Çok ara tablosu.</summary>
        public DbSet<UserRole> UserRoles { get; set; }

        /// <summary>Rol-Yetki Çoka-Çok ara tablosu.</summary>
        public DbSet<RolePermission> RolePermissions { get; set; }

        /// <summary>Kullanıcı-Yetki Çoka-Çok ara tablosu (rol dışı özel yetkiler).</summary>
        public DbSet<UserPermission> UserPermissions { get; set; }

        /// <summary>Sistem aktivite logları — admin Son İşlemler ekranı.</summary>
        public DbSet<SystemLog> SystemLogs { get; set; }

        /// <summary>POI hiyerarşik kategori tablosu.</summary>
        public DbSet<PoiCategory> PoiCategories { get; set; }

        /// <summary>Point of Interest kayıtları tablosu.</summary>
        public DbSet<Poi> Pois { get; set; }

        /// <summary>Ulaşım güzergahları (LineString, EPSG:4326).</summary>
        public DbSet<TransportRoute> TransportRoutes { get; set; }

        /// <summary>Ulaşım durakları (Point, EPSG:4326) — her biri bir güzergaha bağlı.</summary>
        public DbSet<TransportStation> TransportStations { get; set; }

        /// <summary>
        /// Model oluşturma aşaması: sequence tanımları, sütun eşlemeleri,
        /// global soft-delete filtresi ve tohum verileri burada yapılandırılır.
        ///
        /// Migration komutları (Backend/MapApp.API klasöründen çalıştırın):
        ///   dotnet ef migrations add EnterpriseBaseEntityAndSequences --project MapApp.API
        ///   dotnet ef database update --project MapApp.API
        /// </summary>
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // PostgreSQL IDENTITY yerine her tablo için ayrı sequence (dizi) nesnesi tanımlanır.
            ConfigurePostgreSqlSequences(modelBuilder);

            ConfigureUserEntity(modelBuilder);
            ConfigurePointEntity(modelBuilder);
            ConfigureLineEntity(modelBuilder);
            ConfigurePolygonEntity(modelBuilder);

            ConfigureRoleEntity(modelBuilder);
            ConfigurePermissionEntity(modelBuilder);
            ConfigureUserRoleEntity(modelBuilder);
            ConfigureRolePermissionEntity(modelBuilder);
            ConfigureUserPermissionEntity(modelBuilder);
            ConfigureSystemLogEntity(modelBuilder);
            ConfigurePoiCategoryEntity(modelBuilder);
            ConfigurePoiEntity(modelBuilder);
            ConfigureTransportRouteEntity(modelBuilder);
            ConfigureTransportStationEntity(modelBuilder);

            SeedPermissions(modelBuilder);
            SeedSuperAdminAndRole(modelBuilder);
            SeedSystemLogs(modelBuilder);
            SeedPoiCategories(modelBuilder);
        }

        /// <summary>
        /// Her BaseEntity türevi tablo için PostgreSQL sequence nesnelerini oluşturur.
        /// IDENTITY (SERIAL) yerine nextval('..._Id_Seq') ile kimlik üretimi kurumsal standarttır.
        /// </summary>
        private static void ConfigurePostgreSqlSequences(ModelBuilder modelBuilder)
        {
            modelBuilder.HasSequence<int>("User_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("Role_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("Permission_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("PointData_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("LineData_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("PolygonData_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("SystemLog_Id_Seq").StartsAt(1).IncrementsBy(1);
            // Tohum kategorileri 1–N; yeni kayıtlar HiLo çakışmasın diye 1000'den başlar
            modelBuilder.HasSequence<int>("PoiCategory_Id_Seq").StartsAt(1000).IncrementsBy(1);
            modelBuilder.HasSequence<int>("Poi_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("TransportRoute_Id_Seq").StartsAt(1).IncrementsBy(1);
            modelBuilder.HasSequence<int>("TransportStation_Id_Seq").StartsAt(1).IncrementsBy(1);
        }

        /// <summary>
        /// BaseEntity'den türeyen tüm entity'ler için ortak yapılandırmayı uygular:
        /// sequence tabanlı Id, CreatedAt/IsActive/IsDeleted sütun eşlemeleri ve global query filter.
        /// </summary>
        /// <typeparam name="TEntity">BaseEntity türevi entity tipi</typeparam>
        /// <param name="modelBuilder">EF Core model builder</param>
        /// <param name="sequenceName">PostgreSQL sequence adı (ör. User_Id_Seq)</param>
        /// <param name="createdAtColumnName">Oluşturulma zamanı sütun adı (snake_case)</param>
        /// <param name="configureEntity">Entity'ye özgü ek Fluent API yapılandırması</param>
        private static void ConfigureBaseEntity<TEntity>(
            ModelBuilder modelBuilder,
            string sequenceName,
            string createdAtColumnName,
            Action<EntityTypeBuilder<TEntity>>? configureEntity = null)
            where TEntity : BaseEntity
        {
            modelBuilder.Entity<TEntity>(entity =>
            {
                // Birincil anahtar: PostgreSQL sequence (UseHiLo) ile üretilir; IDENTITY kullanılmaz.
                entity.Property(e => e.Id)
                    .HasColumnName("id")
                    .UseHiLo(sequenceName);

                entity.Property(e => e.CreatedAt).HasColumnName(createdAtColumnName);
                entity.Property(e => e.IsActive).HasColumnName("is_active");
                entity.Property(e => e.IsDeleted).HasColumnName("is_deleted");

                // Global Query Filter: tüm sorgulara otomatik WHERE is_deleted = false eklenir.
                // Silinen kayıtlar varsayılan olarak listelenmez; IgnoreQueryFilters() ile atlanabilir.
                entity.HasQueryFilter(e => !e.IsDeleted);

                configureEntity?.Invoke(entity);
            });
        }

        /// <summary>
        /// User entity'sinin sütun adı eşlemelerini ve sequence yapılandırmasını tanımlar.
        /// </summary>
        private static void ConfigureUserEntity(ModelBuilder modelBuilder)
        {
            ConfigureBaseEntity<User>(modelBuilder, "User_Id_Seq", "created_at", entity =>
            {
                entity.Property(e => e.Username).HasColumnName("username");
                entity.Property(e => e.Email).HasColumnName("email");
                entity.Property(e => e.PasswordHash).HasColumnName("password_hash");
                // PostgreSQL jsonb: keybind objesi şema kırmadan genişletilebilir.
                entity.Property(e => e.KeybindSettings).HasColumnName("keybind_settings").HasColumnType("jsonb");
                entity.Property(e => e.DefaultDrawColor).HasColumnName("default_draw_color").HasMaxLength(16);
                entity.Property(e => e.IsContinuousDrawing).HasColumnName("is_continuous_drawing");
                entity.Property(e => e.UseCrosshairCursor).HasColumnName("use_crosshair_cursor");
                entity.Property(e => e.HeatmapShortcut).HasColumnName("heatmap_shortcut").HasMaxLength(16);
                entity.Property(e => e.IsClusteringEnabled).HasColumnName("is_clustering_enabled");
                entity.Property(e => e.ShowMeasurements).HasColumnName("show_measurements");
                entity.Property(e => e.ModifiedDate).HasColumnName("modified_date");
            });
        }

        /// <summary>
        /// Geometri entity'leri (Point, Line, Polygon) için ortak sütun eşlemelerini uygular.
        /// CreatedAt, mevcut created_date sütununa eşlenerek geriye dönük şema uyumluluğu korunur.
        /// </summary>
        private static void ConfigureGeometryEntity<T>(
            ModelBuilder modelBuilder,
            string sequenceName) where T : BaseEntity
        {
            ConfigureBaseEntity<T>(modelBuilder, sequenceName, "created_date", entity =>
            {
                entity.Property("Name").HasColumnName("name");
                entity.Property("Color").HasColumnName("color").HasMaxLength(16);
                entity.Property("Geom").HasColumnName("geom");
                entity.Property("UserId").HasColumnName("user_id");
                entity.Property("SessionId").HasColumnName("session_id").HasMaxLength(64);
                entity.Property("ModifiedDate").HasColumnName("modified_date");
                // Son güncellemeyi yapan kullanıcı Id'si — sürükle-bırak ve öznitelik düzenlemelerinde audit için
                entity.Property("ModifiedUserId").HasColumnName("modified_user_id");
            });
        }

        private static void ConfigurePointEntity(ModelBuilder modelBuilder) =>
            ConfigureGeometryEntity<PointData>(modelBuilder, "PointData_Id_Seq");

        private static void ConfigureLineEntity(ModelBuilder modelBuilder) =>
            ConfigureGeometryEntity<LineData>(modelBuilder, "LineData_Id_Seq");

        private static void ConfigurePolygonEntity(ModelBuilder modelBuilder) =>
            ConfigureGeometryEntity<PolygonData>(modelBuilder, "PolygonData_Id_Seq");

        /// <summary>
        /// Role entity'sinin sütun adı eşlemelerini, kısıtlamalarını ve soft-delete filtresini yapılandırır.
        /// </summary>
        private static void ConfigureRoleEntity(ModelBuilder modelBuilder)
        {
            ConfigureBaseEntity<Role>(modelBuilder, "Role_Id_Seq", "created_at", entity =>
            {
                entity.Property(e => e.Name).HasColumnName("name").HasMaxLength(100).IsRequired();
                entity.Property(e => e.Description).HasColumnName("description").HasMaxLength(500);

                // Rol adı benzersiz olmalıdır — aynı isimde iki rol oluşturulamaz
                entity.HasIndex(e => e.Name).IsUnique();
            });
        }

        /// <summary>
        /// Permission entity'sinin sütun adı eşlemelerini ve benzersiz SystemName indeksini yapılandırır.
        /// </summary>
        private static void ConfigurePermissionEntity(ModelBuilder modelBuilder)
        {
            ConfigureBaseEntity<Permission>(modelBuilder, "Permission_Id_Seq", "created_at", entity =>
            {
                entity.Property(e => e.Name).HasColumnName("name").HasMaxLength(200).IsRequired();
                entity.Property(e => e.Description).HasColumnName("description").HasMaxLength(500);
                entity.Property(e => e.SystemName).HasColumnName("system_name").HasMaxLength(100).IsRequired();
                // Coğrafi alan yetkileri için opsiyonel PostGIS sınır poligonu (normal yetkilerde null)
                entity.Property(e => e.Boundary).HasColumnName("boundary").HasColumnType("geometry");

                // SystemName kod tarafında yetki kontrolü için benzersiz olmalıdır
                entity.HasIndex(e => e.SystemName).IsUnique();
            });
        }

        /// <summary>
        /// UserRole ara tablosunu yapılandırır: birleşik anahtar, yabancı anahtarlar ve Çoka-Çok ilişki.
        /// Ara tablolar BaseEntity'den türemez; soft-delete filtresi uygulanmaz.
        /// </summary>
        private static void ConfigureUserRoleEntity(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<UserRole>(entity =>
            {
                entity.HasKey(ur => new { ur.UserId, ur.RoleId });

                entity.Property(e => e.UserId).HasColumnName("user_id");
                entity.Property(e => e.RoleId).HasColumnName("role_id");

                entity.HasOne(ur => ur.User)
                    .WithMany(u => u.UserRoles)
                    .HasForeignKey(ur => ur.UserId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(ur => ur.Role)
                    .WithMany(r => r.UserRoles)
                    .HasForeignKey(ur => ur.RoleId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        /// <summary>
        /// RolePermission ara tablosunu yapılandırır.
        /// </summary>
        private static void ConfigureRolePermissionEntity(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<RolePermission>(entity =>
            {
                entity.HasKey(rp => new { rp.RoleId, rp.PermissionId });

                entity.Property(e => e.RoleId).HasColumnName("role_id");
                entity.Property(e => e.PermissionId).HasColumnName("permission_id");

                entity.HasOne(rp => rp.Role)
                    .WithMany(r => r.RolePermissions)
                    .HasForeignKey(rp => rp.RoleId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(rp => rp.Permission)
                    .WithMany(p => p.RolePermissions)
                    .HasForeignKey(rp => rp.PermissionId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        /// <summary>
        /// UserPermission ara tablosunu yapılandırır.
        /// </summary>
        private static void ConfigureUserPermissionEntity(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<UserPermission>(entity =>
            {
                entity.HasKey(up => new { up.UserId, up.PermissionId });

                entity.Property(e => e.UserId).HasColumnName("user_id");
                entity.Property(e => e.PermissionId).HasColumnName("permission_id");

                entity.HasOne(up => up.User)
                    .WithMany(u => u.UserPermissions)
                    .HasForeignKey(up => up.UserId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasOne(up => up.Permission)
                    .WithMany(p => p.UserPermissions)
                    .HasForeignKey(up => up.PermissionId)
                    .OnDelete(DeleteBehavior.Cascade);
            });
        }

        /// <summary>
        /// Permissions tablosuna kurumsal granüler yetki kayıtlarını tohumlar (seed).
        /// HasData ile tanımlanan kayıtlar migration uygulandığında otomatik eklenir/güncellenir.
        /// Sabit Id değerleri migration tutarlılığı ve rol-yetki eşlemeleri için gereklidir.
        /// </summary>
        private static void SeedPermissions(ModelBuilder modelBuilder)
        {
            // Tüm seed yetkilerinde ortak audit alanları
            static Permission P(int id, string name, string description, string systemName) => new()
            {
                Id = id,
                Name = name,
                Description = description,
                SystemName = systemName,
                CreatedAt = SeedAnchorDate,
                IsActive = true,
                IsDeleted = false
            };

            modelBuilder.Entity<Permission>().HasData(
                // Harita görüntüleme — geometri tipine göre ayrılmış (1–3)
                P(1, "Nokta Görüntüleme", "Haritadaki nokta verilerini görüntüleme", "map.view_point"),
                P(2, "Çizgi Görüntüleme", "Haritadaki çizgi verilerini görüntüleme", "map.view_line"),
                P(3, "Poligon Görüntüleme", "Haritadaki poligon verilerini görüntüleme", "map.view_polygon"),

                // Harita çizim — geometri tipine göre ayrılmış (4–6)
                P(4, "Nokta Çizme", "Haritaya yeni nokta ekleme", "map.draw_point"),
                P(5, "Çizgi Çizme", "Haritaya yeni çizgi ekleme", "map.draw_line"),
                P(6, "Poligon Çizme", "Haritaya yeni poligon ekleme", "map.draw_polygon"),

                // Harita düzenleme ve silme (7–10)
                P(7, "Geometri Düzenleme", "Mevcut çizimlerin koordinatlarını değiştirme", "map.edit_geometry"),
                P(8, "Öznitelik Düzenleme", "Çizimlerin isim, renk gibi detaylarını değiştirme", "map.edit_attributes"),
                P(9, "Envanter Silme", "Haritadaki envanterleri silme", "map.delete_feature"),
                P(10, "Coğrafi Sınır Atlama", "Bölge kısıtlamalarına takılmadan çizim yapabilme", "map.geofence.bypass"),

                // Uygulama panelleri (11–12)
                P(11, "Arşiv Paneli Erişimi", "Sağdaki veri arşiv panelini açabilme", "map.archive.view"),
                P(12, "Ayarlar Erişimi", "Kısayol ve sistem ayarları menüsüne erişim", "system.settings.view"),

                // Kullanıcı yönetimi (13–15)
                P(13, "Kullanıcıları Görüntüleme", "Sistemdeki kullanıcıları listeleme", "admin.users.view"),
                P(14, "Kullanıcı Oluşturma", "Yeni kullanıcı kaydı açma", "admin.users.create"),
                P(15, "Kullanıcı Düzenleme", "Kullanıcıların aktif/pasif durumunu ve bilgilerini değiştirme", "admin.users.edit"),

                // Rol ve yönetim paneli (16–18)
                P(16, "Rolleri Görüntüleme", "Sistem rollerini ve yetki matrisini listeleme", "admin.roles.view"),
                P(17, "Rol Yönetimi", "Rol oluşturma ve yetkileri değiştirme", "admin.roles.manage"),
                P(18, "Dashboard Erişimi", "Yönetici panosu istatistiklerini görme", "admin.dashboard.view"),

                // POI modülü (100–104) — 19+ aralığı dinamik map.region.* için ayrılmıştır
                P(100, "POI Görüntüleme", "Haritadaki ve listedeki POI kayıtlarını görüntüleme", "poi.view"),
                P(101, "POI Oluşturma", "Haritaya yeni POI ekleme", "poi.create"),
                P(102, "POI Düzenleme", "Mevcut POI kayıtlarını düzenleme", "poi.edit"),
                P(103, "POI Silme", "POI kayıtlarını silme", "poi.delete"),
                P(104, "POI Kategori Yönetimi", "POI kategori ağacını oluşturma ve düzenleme", "poi.category.manage")

                // NOT: Statik coğrafi bölge yetkileri (map.region.*) kaldırıldı.
                // Coğrafi çalışma alanları artık spatial_permissions tablosunda dinamik olarak yönetilir.
            );
        }

        /// <summary>
        /// Varsayılan rolleri, Super Admin kullanıcısını ve rol-yetki ilişkilerini tohumlar.
        /// Sistem Yöneticisi rolüne tüm granüler yetkiler; Standart Kullanıcı rolüne temel harita yetkileri atanır.
        /// </summary>
        private static void SeedSuperAdminAndRole(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<Role>().HasData(
                new Role
                {
                    Id = 1,
                    Name = "Sistem Yöneticisi",
                    Description = "Sistemdeki tüm yetkilere sahip varsayılan rol.",
                    CreatedAt = SeedAnchorDate,
                    IsActive = true,
                    IsDeleted = false
                },
                new Role
                {
                    Id = 2,
                    Name = "Standart Kullanıcı",
                    Description = "Haritayı görüntüleme ve temel çizim işlemleri için varsayılan rol.",
                    CreatedAt = SeedAnchorDate,
                    IsActive = true,
                    IsDeleted = false
                },
                new Role
                {
                    Id = 10,
                    Name = "cbsadmin",
                    Description = "CBS yönetici rolü — mevcut admin yetkilerinin tamamına sahiptir.",
                    CreatedAt = SeedAnchorDate,
                    IsActive = true,
                    IsDeleted = false
                },
                new Role
                {
                    Id = 11,
                    Name = "cbsoperator",
                    Description = "CBS operatör rolü — POI ekleme/düzenleme ve harita görüntüleme.",
                    CreatedAt = SeedAnchorDate,
                    IsActive = true,
                    IsDeleted = false
                },
                new Role
                {
                    Id = 12,
                    Name = "cbsuser",
                    Description = "CBS kullanıcı rolü — şimdilik pasif/işlevsiz (yetki atanmamış).",
                    CreatedAt = SeedAnchorDate,
                    IsActive = false,
                    IsDeleted = false
                }
            );

            modelBuilder.Entity<User>().HasData(
                new User
                {
                    Id = 1,
                    Username = "admin",
                    Email = "admin@example.com",
                    PasswordHash = DefaultAdminPasswordHash,
                    CreatedAt = SeedAnchorDate,
                    IsActive = true,
                    IsDeleted = false,
                    ModifiedDate = SeedAnchorDate
                }
            );

            modelBuilder.Entity<UserRole>().HasData(
                new UserRole { UserId = 1, RoleId = 1 }
            );

            // Sistem Yöneticisi rolüne tüm yetkilerin atanması
            var adminRolePermissions = SeedPermissionIds
                .Select(permissionId => new RolePermission { RoleId = 1, PermissionId = permissionId })
                .ToArray();

            // cbsadmin — mevcut admin yetkilerinin tamamı
            var cbsAdminRolePermissions = SeedPermissionIds
                .Select(permissionId => new RolePermission { RoleId = 10, PermissionId = permissionId })
                .ToArray();

            modelBuilder.Entity<RolePermission>().HasData(adminRolePermissions);
            modelBuilder.Entity<RolePermission>().HasData(cbsAdminRolePermissions);

            // Standart Kullanıcı rolüne temel harita yetkilerinin atanması
            var standardRolePermissions = StandardUserPermissionIds
                .Select(permissionId => new RolePermission { RoleId = 2, PermissionId = permissionId })
                .ToArray();

            modelBuilder.Entity<RolePermission>().HasData(standardRolePermissions);

            // cbsoperator — görüntüleme + POI CRUD
            var operatorRolePermissions = CbsOperatorPermissionIds
                .Select(permissionId => new RolePermission { RoleId = 11, PermissionId = permissionId })
                .ToArray();

            modelBuilder.Entity<RolePermission>().HasData(operatorRolePermissions);
        }

        /// <summary>SystemLog entity sütun eşlemeleri ve PostgreSQL sequence yapılandırması.</summary>
        private static void ConfigureSystemLogEntity(ModelBuilder modelBuilder)
        {
            modelBuilder.Entity<SystemLog>(entity =>
            {
                entity.ToTable("system_logs");

                entity.Property(e => e.Id)
                    .HasColumnName("id")
                    .UseHiLo("SystemLog_Id_Seq");

                entity.Property(e => e.ActionType)
                    .HasColumnName("action_type")
                    .HasMaxLength(50)
                    .IsRequired();

                entity.Property(e => e.ActionName)
                    .HasColumnName("action_name")
                    .HasMaxLength(200)
                    .IsRequired();

                entity.Property(e => e.Username)
                    .HasColumnName("username")
                    .HasMaxLength(100)
                    .IsRequired();

                entity.Property(e => e.GeometryName)
                    .HasColumnName("geometry_name")
                    .HasMaxLength(200);

                entity.Property(e => e.Coordinates)
                    .HasColumnName("coordinates");

                entity.Property(e => e.ColorCode)
                    .HasColumnName("color_code")
                    .HasMaxLength(16);

                entity.Property(e => e.CreatedAt)
                    .HasColumnName("created_at");
            });
        }

        /// <summary>Frontend testi için örnek sistem log kayıtları.</summary>
        private static void SeedSystemLogs(ModelBuilder modelBuilder)
        {
            var logAnchor = new DateTime(2026, 7, 11, 10, 0, 0, DateTimeKind.Utc);

            modelBuilder.Entity<SystemLog>().HasData(
                new SystemLog
                {
                    Id = 1,
                    ActionType = "Polygon",
                    ActionName = "Çizim Oluşturuldu",
                    Username = "Fikret",
                    GeometryName = "poli123",
                    Coordinates = "[[32.12,39.45],[32.14,39.46],[32.13,39.44],[32.12,39.45]]",
                    ColorCode = "#3388ff",
                    CreatedAt = logAnchor,
                },
                new SystemLog
                {
                    Id = 2,
                    ActionType = "User",
                    ActionName = "Kullanıcı Giriş Yaptı",
                    Username = "Fikret",
                    CreatedAt = logAnchor.AddHours(-1),
                },
                new SystemLog
                {
                    Id = 3,
                    ActionType = "Line",
                    ActionName = "Çizim Silindi",
                    Username = "Ayşe",
                    GeometryName = "ana_hat_07",
                    Coordinates = "[[32.08,39.42],[32.11,39.44]]",
                    ColorCode = "#e74c3c",
                    CreatedAt = logAnchor.AddHours(-3),
                }
            );
        }

        /// <summary>POI kategori entity yapılandırması — self-referencing ParentId ağacı.</summary>
        private static void ConfigurePoiCategoryEntity(ModelBuilder modelBuilder)
        {
            ConfigureBaseEntity<PoiCategory>(modelBuilder, "PoiCategory_Id_Seq", "created_at", entity =>
            {
                entity.ToTable("poi_categories");
                entity.Property(e => e.Name).HasColumnName("name").HasMaxLength(200).IsRequired();
                entity.Property(e => e.ParentId).HasColumnName("parent_id");

                entity.HasOne(e => e.Parent)
                    .WithMany(e => e.Children)
                    .HasForeignKey(e => e.ParentId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasIndex(e => new { e.ParentId, e.Name });
            });
        }

        /// <summary>POI entity yapılandırması — Point geometri, kategori ve kullanıcı FK.</summary>
        private static void ConfigurePoiEntity(ModelBuilder modelBuilder)
        {
            ConfigureBaseEntity<Poi>(modelBuilder, "Poi_Id_Seq", "created_at", entity =>
            {
                entity.ToTable("pois");
                entity.Property(e => e.Name).HasColumnName("name").HasMaxLength(200).IsRequired();
                entity.Property(e => e.CategoryId).HasColumnName("category_id");
                entity.Property(e => e.WorkingHours).HasColumnName("working_hours").HasMaxLength(4000);
                entity.Property(e => e.Geom).HasColumnName("geom").HasColumnType("geometry(Point,4326)");
                entity.Property(e => e.UserId).HasColumnName("user_id");
                entity.Property(e => e.ModifiedDate).HasColumnName("modified_date");

                entity.HasOne(e => e.Category)
                    .WithMany(e => e.Pois)
                    .HasForeignKey(e => e.CategoryId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasOne(e => e.User)
                    .WithMany(u => u.Pois)
                    .HasForeignKey(e => e.UserId)
                    .OnDelete(DeleteBehavior.Restrict);

                entity.HasIndex(e => e.CategoryId);
                entity.HasIndex(e => e.UserId);
            });
        }

        /// <summary>Ulaşım güzergahı — mantıksal grup; fiziksel geometri yalnızca OsrmRouteGeom.</summary>
        private static void ConfigureTransportRouteEntity(ModelBuilder modelBuilder)
        {
            ConfigureBaseEntity<TransportRoute>(modelBuilder, "TransportRoute_Id_Seq", "created_at", entity =>
            {
                entity.ToTable("transport_routes");
                entity.Property(e => e.Name).HasColumnName("name").HasMaxLength(200).IsRequired();
                entity.Property(e => e.Color).HasColumnName("color").HasMaxLength(20).IsRequired();
                entity.Property(e => e.OsrmRouteGeom)
                    .HasColumnName("osrm_route_geom")
                    .HasColumnType("geometry(LineString,4326)");
                entity.Property(e => e.CreatedByUserId).HasColumnName("created_by_user_id");
                entity.Property(e => e.ModifiedByUserId).HasColumnName("modified_by_user_id");
            });
        }

        /// <summary>Ulaşım durağı — Point geometri (EPSG:4326), güzergaha 1:N.</summary>
        private static void ConfigureTransportStationEntity(ModelBuilder modelBuilder)
        {
            ConfigureBaseEntity<TransportStation>(modelBuilder, "TransportStation_Id_Seq", "created_at", entity =>
            {
                entity.ToTable("transport_stations");
                entity.Property(e => e.Name).HasColumnName("name").HasMaxLength(200).IsRequired();
                entity.Property(e => e.TransportRouteId).HasColumnName("transport_route_id");
                entity.Property(e => e.OrderIndex).HasColumnName("order_index");
                entity.Property(e => e.Geom).HasColumnName("geom").HasColumnType("geometry(Point,4326)");
                entity.Property(e => e.CreatedByUserId).HasColumnName("created_by_user_id");
                entity.Property(e => e.ModifiedByUserId).HasColumnName("modified_by_user_id");

                entity.HasOne(e => e.TransportRoute)
                    .WithMany(r => r.Stations)
                    .HasForeignKey(e => e.TransportRouteId)
                    .OnDelete(DeleteBehavior.Cascade);

                entity.HasIndex(e => e.TransportRouteId);
                entity.HasIndex(e => new { e.TransportRouteId, e.OrderIndex });
            });
        }

        /// <summary>
        /// Başlangıç POI kategori ağacı — ana sektörler ve detaylı alt kategoriler.
        /// Yeni kategoriler API üzerinden eklenebilir; bu seed yalnızca ilk kurulum içindir.
        /// </summary>
        private static void SeedPoiCategories(ModelBuilder modelBuilder)
        {
            static PoiCategory C(int id, string name, int? parentId) => new()
            {
                Id = id,
                Name = name,
                ParentId = parentId,
                CreatedAt = SeedAnchorDate,
                IsActive = true,
                IsDeleted = false
            };

            modelBuilder.Entity<PoiCategory>().HasData(
                // --- Eğitim (1) ---
                C(1, "Eğitim", null),
                C(2, "Anaokulu / Kreş", 1),
                C(3, "İlkokul", 1),
                C(4, "Ortaokul", 1),
                C(5, "Lise", 1),
                C(6, "Üniversite / MYO", 1),
                C(7, "Kurs / Dershane", 1),
                C(8, "Kütüphane", 1),

                // --- Sağlık (10) ---
                C(10, "Sağlık", null),
                C(11, "Devlet Hastanesi", 10),
                C(12, "Özel Hastane", 10),
                C(13, "Aile Sağlığı Merkezi", 10),
                C(14, "Poliklinik", 10),
                C(15, "Diş Kliniği", 10),
                C(16, "Eczane", 10),
                C(17, "Acil Servis / 112", 10),
                C(18, "Laboratuvar / Görüntüleme", 10),
                C(19, "Optik / Göz Merkezi", 10),

                // --- Yeme-İçme (20) ---
                C(20, "Yeme-İçme", null),
                C(21, "Restoran", 20),
                C(22, "Kafe / Kahve Dükkanı", 20),
                C(23, "Fast Food", 20),
                C(24, "Fırın / Pastane", 20),
                C(25, "Kuruyemiş / Şarküteri", 20),
                C(26, "Lokanta / Ev Yemekleri", 20),
                C(27, "Bar / Pub", 20),
                C(28, "Tatlıcı / Dondurma", 20),

                // --- Alışveriş (30) ---
                C(30, "Alışveriş", null),
                C(31, "Market / Süpermarket", 30),
                C(32, "AVM", 30),
                C(33, "Giyim / Ayakkabı", 30),
                C(34, "Elektronik", 30),
                C(35, "Kitabevi / Kırtasiye", 30),
                C(36, "Yapı Market", 30),
                C(37, "Eczane Market / Kozmetik", 30),
                C(38, "Çiçekçi", 30),

                // --- Ulaşım (40) ---
                C(40, "Ulaşım", null),
                C(41, "Otobüs Durağı", 40),
                C(42, "Metro / Raylı Sistem", 40),
                C(43, "Otogar / Terminal", 40),
                C(44, "Otopark", 40),
                C(45, "Akaryakıt İstasyonu", 40),
                C(46, "Şarj İstasyonu (EV)", 40),
                C(47, "Taksi Durağı", 40),
                C(48, "Araç Kiralama", 40),

                // --- Kamu / Resmi (50) ---
                C(50, "Kamu / Resmi", null),
                C(51, "Belediye / Muhtarlık", 50),
                C(52, "Emniyet / Karakol", 50),
                C(53, "Nüfus / Kaymakamlık", 50),
                C(54, "Vergi Dairesi", 50),
                C(55, "PTT / Postane", 50),
                C(56, "Adliye / Noter", 50),
                C(57, "İtfaiye", 50),

                // --- Spor / Eğlence (60) ---
                C(60, "Spor / Eğlence", null),
                C(61, "Spor Salonu / Fitness", 60),
                C(62, "Stadyum / Spor Kompleksi", 60),
                C(63, "Park / Yeşil Alan", 60),
                C(64, "Sinema", 60),
                C(65, "Tiyatro / Konser Salonu", 60),
                C(66, "Müze / Sergi", 60),
                C(67, "Oyun Salonu / Bowling", 60),
                C(68, "Çocuk Parkı / Oyun Alanı", 60),

                // --- Turizm / Konaklama (70) ---
                C(70, "Turizm / Konaklama", null),
                C(71, "Otel", 70),
                C(72, "Pansiyon / Apart", 70),
                C(73, "Kamp / Karavan", 70),
                C(74, "Turistik Alan / Anıt", 70),
                C(75, "Tur Acentesi", 70),
                C(76, "Bilgi / Tanıtım Noktası", 70),

                // --- Finans (80) ---
                C(80, "Finans", null),
                C(81, "Banka Şubesi", 80),
                C(82, "ATM", 80),
                C(83, "Döviz Bürosu", 80),
                C(84, "Sigorta Acentesi", 80),

                // --- Din / İnanç (90) ---
                C(90, "Din / İnanç", null),
                C(91, "Cami", 90),
                C(92, "Kilise", 90),
                C(93, "Sinagog", 90),
                C(94, "Cemevi", 90),

                // --- Hizmet / Teknik (100) ---
                C(100, "Hizmet / Teknik", null),
                C(101, "Kuaför / Güzellik Salonu", 100),
                C(102, "Oto Yıkama / Servis", 100),
                C(103, "Tamirhane / Atölye", 100),
                C(104, "Kargo / Kurye", 100),
                C(105, "Çamaşırhane / Dry Clean", 100),
                C(106, "Veteriner", 100),
                C(107, "İşyeri / Ofis", 100)
            );
        }
    }
}
