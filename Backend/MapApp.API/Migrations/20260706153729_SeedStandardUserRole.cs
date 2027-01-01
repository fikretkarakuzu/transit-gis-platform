using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class SeedStandardUserRole : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Idempotent seed — mevcut veritabanlarında çakışma olmaz
            migrationBuilder.Sql("""
                INSERT INTO roles (id, description, name)
                VALUES (2, 'Sadece haritayı görüntüleme ve kendi çizimlerini yapma yetkisine sahip temel rol.', 'Standart Kullanıcı')
                ON CONFLICT (id) DO UPDATE SET
                    description = EXCLUDED.description,
                    name = EXCLUDED.name;

                INSERT INTO role_permissions (role_id, permission_id) VALUES
                    (2, 3), (2, 4)
                ON CONFLICT (role_id, permission_id) DO NOTHING;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DELETE FROM role_permissions WHERE role_id = 2 AND permission_id IN (3, 4);
                DELETE FROM roles WHERE id = 2;
                """);
        }
    }
}
