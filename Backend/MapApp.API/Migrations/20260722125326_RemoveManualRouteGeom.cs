using Microsoft.EntityFrameworkCore.Migrations;
using NetTopologySuite.Geometries;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class RemoveManualRouteGeom : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "geom",
                table: "transport_routes");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<LineString>(
                name: "geom",
                table: "transport_routes",
                type: "geometry(LineString,4326)",
                nullable: false);
        }
    }
}
