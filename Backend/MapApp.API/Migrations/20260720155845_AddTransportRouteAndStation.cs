using System;
using Microsoft.EntityFrameworkCore.Migrations;
using NetTopologySuite.Geometries;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddTransportRouteAndStation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence<int>(
                name: "TransportRoute_Id_Seq");

            migrationBuilder.CreateSequence<int>(
                name: "TransportStation_Id_Seq");

            migrationBuilder.CreateTable(
                name: "transport_routes",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    color = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    geom = table.Column<LineString>(type: "geometry(LineString,4326)", nullable: false),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    is_active = table.Column<bool>(type: "boolean", nullable: false),
                    is_deleted = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_transport_routes", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "transport_stations",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    transport_route_id = table.Column<int>(type: "integer", nullable: false),
                    order_index = table.Column<int>(type: "integer", nullable: false),
                    geom = table.Column<Point>(type: "geometry(Point,4326)", nullable: false),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    is_active = table.Column<bool>(type: "boolean", nullable: false),
                    is_deleted = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_transport_stations", x => x.id);
                    table.ForeignKey(
                        name: "FK_transport_stations_transport_routes_transport_route_id",
                        column: x => x.transport_route_id,
                        principalTable: "transport_routes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_transport_stations_transport_route_id",
                table: "transport_stations",
                column: "transport_route_id");

            migrationBuilder.CreateIndex(
                name: "IX_transport_stations_transport_route_id_order_index",
                table: "transport_stations",
                columns: new[] { "transport_route_id", "order_index" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "transport_stations");

            migrationBuilder.DropTable(
                name: "transport_routes");

            migrationBuilder.DropSequence(
                name: "TransportRoute_Id_Seq");

            migrationBuilder.DropSequence(
                name: "TransportStation_Id_Seq");
        }
    }
}
