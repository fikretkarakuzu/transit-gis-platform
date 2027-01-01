using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddModifiedUserIdToGeometries : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "modified_user_id",
                table: "polygon_datas",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "modified_user_id",
                table: "point_datas",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "modified_user_id",
                table: "line_datas",
                type: "integer",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "modified_user_id",
                table: "polygon_datas");

            migrationBuilder.DropColumn(
                name: "modified_user_id",
                table: "point_datas");

            migrationBuilder.DropColumn(
                name: "modified_user_id",
                table: "line_datas");
        }
    }
}
