using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddSessionIdToGeometries : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SessionId",
                table: "Points",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SessionId",
                table: "Lines",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SessionId",
                table: "Polygons",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SessionId",
                table: "Points");

            migrationBuilder.DropColumn(
                name: "SessionId",
                table: "Lines");

            migrationBuilder.DropColumn(
                name: "SessionId",
                table: "Polygons");
        }
    }
}
