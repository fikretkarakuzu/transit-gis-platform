using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddTransportAuditUserIds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "created_by_user_id",
                table: "transport_stations",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "modified_by_user_id",
                table: "transport_stations",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "created_by_user_id",
                table: "transport_routes",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "modified_by_user_id",
                table: "transport_routes",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "created_by_user_id",
                table: "transport_stations");

            migrationBuilder.DropColumn(
                name: "modified_by_user_id",
                table: "transport_stations");

            migrationBuilder.DropColumn(
                name: "created_by_user_id",
                table: "transport_routes");

            migrationBuilder.DropColumn(
                name: "modified_by_user_id",
                table: "transport_routes");
        }
    }
}
