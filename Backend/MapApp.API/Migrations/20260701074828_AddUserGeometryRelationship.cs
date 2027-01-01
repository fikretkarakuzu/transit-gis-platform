using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddUserGeometryRelationship : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "UserId",
                table: "Polygons",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "UserId",
                table: "Points",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "UserId",
                table: "Lines",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateIndex(
                name: "IX_Polygons_UserId",
                table: "Polygons",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_Points_UserId",
                table: "Points",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_Lines_UserId",
                table: "Lines",
                column: "UserId");

            // Mevcut kayıtlar default 0 ile oluştuğu için geçerli bir kullanıcıya bağla
            migrationBuilder.Sql("""
                UPDATE "Lines" SET "UserId" = (SELECT MIN("Id") FROM "Users") WHERE "UserId" = 0;
                UPDATE "Points" SET "UserId" = (SELECT MIN("Id") FROM "Users") WHERE "UserId" = 0;
                UPDATE "Polygons" SET "UserId" = (SELECT MIN("Id") FROM "Users") WHERE "UserId" = 0;
                """);

            migrationBuilder.AddForeignKey(
                name: "FK_Lines_Users_UserId",
                table: "Lines",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_Points_Users_UserId",
                table: "Points",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_Polygons_Users_UserId",
                table: "Polygons",
                column: "UserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Lines_Users_UserId",
                table: "Lines");

            migrationBuilder.DropForeignKey(
                name: "FK_Points_Users_UserId",
                table: "Points");

            migrationBuilder.DropForeignKey(
                name: "FK_Polygons_Users_UserId",
                table: "Polygons");

            migrationBuilder.DropIndex(
                name: "IX_Polygons_UserId",
                table: "Polygons");

            migrationBuilder.DropIndex(
                name: "IX_Points_UserId",
                table: "Points");

            migrationBuilder.DropIndex(
                name: "IX_Lines_UserId",
                table: "Lines");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "Polygons");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "Points");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "Lines");
        }
    }
}
