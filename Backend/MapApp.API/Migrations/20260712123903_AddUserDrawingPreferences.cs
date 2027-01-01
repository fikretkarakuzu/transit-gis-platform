using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddUserDrawingPreferences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "default_draw_color",
                table: "users",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "heatmap_shortcut",
                table: "users",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<bool>(
                name: "is_continuous_drawing",
                table: "users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "use_crosshair_cursor",
                table: "users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.UpdateData(
                table: "users",
                keyColumn: "id",
                keyValue: 1,
                columns: new[] { "default_draw_color", "heatmap_shortcut", "is_continuous_drawing", "use_crosshair_cursor" },
                values: new object[] { "#3388ff", "h", false, false });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "default_draw_color",
                table: "users");

            migrationBuilder.DropColumn(
                name: "heatmap_shortcut",
                table: "users");

            migrationBuilder.DropColumn(
                name: "is_continuous_drawing",
                table: "users");

            migrationBuilder.DropColumn(
                name: "use_crosshair_cursor",
                table: "users");
        }
    }
}
