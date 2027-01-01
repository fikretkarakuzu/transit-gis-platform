using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddSystemLogs : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence<int>(
                name: "SystemLog_Id_Seq");

            migrationBuilder.CreateTable(
                name: "system_logs",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    action_type = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: false),
                    action_name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    username = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    geometry_name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    coordinates = table.Column<string>(type: "text", nullable: true),
                    color_code = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_system_logs", x => x.id);
                });

            migrationBuilder.InsertData(
                table: "system_logs",
                columns: new[] { "id", "action_name", "action_type", "color_code", "coordinates", "created_at", "geometry_name", "username" },
                values: new object[,]
                {
                    { 1, "Çizim Oluşturuldu", "Polygon", "#3388ff", "[[32.12,39.45],[32.14,39.46],[32.13,39.44],[32.12,39.45]]", new DateTime(2026, 7, 11, 10, 0, 0, 0, DateTimeKind.Utc), "poli123", "Fikret" },
                    { 2, "Kullanıcı Giriş Yaptı", "User", null, null, new DateTime(2026, 7, 11, 9, 0, 0, 0, DateTimeKind.Utc), null, "Fikret" },
                    { 3, "Çizim Silindi", "Line", "#e74c3c", "[[32.08,39.42],[32.11,39.44]]", new DateTime(2026, 7, 11, 7, 0, 0, 0, DateTimeKind.Utc), "ana_hat_07", "Ayşe" }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "system_logs");

            migrationBuilder.DropSequence(
                name: "SystemLog_Id_Seq");
        }
    }
}
