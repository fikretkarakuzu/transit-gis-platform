using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace MapApp.API.Migrations
{
    /// <summary>
    /// Yetki seed verilerini geometri tipi ve işlem bazında granüler hale getirir.
    /// Sistem rollerinin (1 ve 2) yetki eşleşmeleri bu migration ile yeniden kurulur.
    /// </summary>
    public partial class RefineGranularPermissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 1,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritadaki nokta verilerini görüntüleme", "Nokta Görüntüleme", "map.view_point" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 2,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritadaki çizgi verilerini görüntüleme", "Çizgi Görüntüleme", "map.view_line" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 3,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritadaki poligon verilerini görüntüleme", "Poligon Görüntüleme", "map.view_polygon" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 4,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritaya yeni nokta ekleme", "Nokta Çizme", "map.draw_point" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 5,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritaya yeni çizgi ekleme", "Çizgi Çizme", "map.draw_line" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 6,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritaya yeni poligon ekleme", "Poligon Çizme", "map.draw_polygon" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 7,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Mevcut çizimlerin koordinatlarını değiştirme", "Geometri Düzenleme", "map.edit_geometry" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 8,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Çizimlerin isim, renk gibi detaylarını değiştirme", "Öznitelik Düzenleme", "map.edit_attributes" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 9,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritadaki envanterleri silme", "Envanter Silme", "map.delete_feature" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 10,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Bölge kısıtlamalarına takılmadan çizim yapabilme", "Coğrafi Sınır Atlama", "map.geofence.bypass" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 11,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Sağdaki veri arşiv panelini açabilme", "Arşiv Paneli Erişimi", "map.archive.view" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 12,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Kısayol ve sistem ayarları menüsüne erişim", "Ayarlar Erişimi", "system.settings.view" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 13,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Sistemdeki kullanıcıları listeleme", "Kullanıcıları Görüntüleme", "admin.users.view" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 14,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Yeni kullanıcı kaydı açma", "Kullanıcı Oluşturma", "admin.users.create" });

            migrationBuilder.InsertData(
                table: "permissions",
                columns: new[] { "id", "created_at", "description", "is_active", "is_deleted", "name", "system_name" },
                values: new object[,]
                {
                    { 15, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "Kullanıcıların aktif/pasif durumunu ve bilgilerini değiştirme", true, false, "Kullanıcı Düzenleme", "admin.users.edit" },
                    { 16, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "Sistem rollerini ve yetki matrisini listeleme", true, false, "Rolleri Görüntüleme", "admin.roles.view" },
                    { 17, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "Rol oluşturma ve yetkileri değiştirme", true, false, "Rol Yönetimi", "admin.roles.manage" },
                    { 18, new DateTime(2026, 1, 1, 0, 0, 0, 0, DateTimeKind.Utc), "Yönetici panosu istatistiklerini görme", true, false, "Dashboard Erişimi", "admin.dashboard.view" }
                });

            // Sistem rollerinin eski yetki eşleşmelerini temizle; yeni granüler listeyle yeniden kur.
            migrationBuilder.Sql("DELETE FROM role_permissions WHERE role_id IN (1, 2);");

            migrationBuilder.InsertData(
                table: "role_permissions",
                columns: new[] { "permission_id", "role_id" },
                values: new object[,]
                {
                    { 1, 1 }, { 2, 1 }, { 3, 1 }, { 4, 1 }, { 5, 1 }, { 6, 1 }, { 7, 1 }, { 8, 1 },
                    { 9, 1 }, { 10, 1 }, { 11, 1 }, { 12, 1 }, { 13, 1 }, { 14, 1 }, { 15, 1 },
                    { 16, 1 }, { 17, 1 }, { 18, 1 },
                    { 1, 2 }, { 2, 2 }, { 3, 2 }, { 4, 2 }, { 5, 2 }, { 11, 2 }, { 12, 2 }
                });

            migrationBuilder.Sql("SELECT setval('\"Permission_Id_Seq\"', COALESCE((SELECT MAX(id) FROM permissions), 0) + 1, false);");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 15, 1 });

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 16, 1 });

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 17, 1 });

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 18, 1 });

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 4, 2 });

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 5, 2 });

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 11, 2 });

            migrationBuilder.DeleteData(
                table: "role_permissions",
                keyColumns: new[] { "permission_id", "role_id" },
                keyValues: new object[] { 12, 2 });

            migrationBuilder.DeleteData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 15);

            migrationBuilder.DeleteData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 16);

            migrationBuilder.DeleteData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 17);

            migrationBuilder.DeleteData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 18);

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 1,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Harita katmanlarını ve çizimleri görüntüleme yetkisi", "Harita Görüntüleme", "map.view" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 2,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritaya yeni nokta geometrisi ekleme yetkisi", "Harita - Nokta Çizme", "map.draw_point" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 3,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritaya yeni çizgi geometrisi ekleme yetkisi", "Harita - Çizgi Çizme", "map.draw_line" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 4,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Haritaya yeni poligon geometrisi ekleme yetkisi", "Harita - Poligon Çizme", "map.draw_polygon" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 5,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Mevcut harita öğelerinin öznitelik ve konumunu düzenleme yetkisi", "Harita - Özellik Düzenleme", "map.edit_feature" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 6,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Harita öğelerini silme (soft delete) yetkisi", "Harita - Özellik Silme", "map.delete_feature" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 7,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Coğrafi sınır (geofence) kısıtlamalarını atlama yetkisi", "Harita - Geofence Atlama", "map.geofence.bypass" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 8,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Kullanıcı listesini ve detaylarını görüntüleme yetkisi", "Kullanıcı Görüntüleme", "admin.users.view" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 9,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Yeni kullanıcı hesabı oluşturma yetkisi", "Kullanıcı Oluşturma", "admin.users.create" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 10,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Mevcut kullanıcı bilgilerini güncelleme yetkisi", "Kullanıcı Düzenleme", "admin.users.edit" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 11,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Kullanıcı hesabını yumuşak silme yetkisi", "Kullanıcı Silme", "admin.users.delete" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 12,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Rol listesini ve rol detaylarını görüntüleme yetkisi", "Rol Görüntüleme", "admin.roles.view" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 13,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Rol oluşturma, düzenleme, silme ve yetki atama işlemleri", "Rol Yönetimi", "admin.roles.manage" });

            migrationBuilder.UpdateData(
                table: "permissions",
                keyColumn: "id",
                keyValue: 14,
                columns: new[] { "description", "name", "system_name" },
                values: new object[] { "Yönetim paneli ve sistem metriklerine erişim yetkisi", "Sistem Panosu", "admin.system.dashboard" });
        }
    }
}
