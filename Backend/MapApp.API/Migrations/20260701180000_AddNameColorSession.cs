using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class AddNameColorSession : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Name ve SessionId önceki migration'larda zaten mevcut; bu migration Color alanını ekler
            migrationBuilder.AddColumn<string>(
                name: "Color",
                table: "Points",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "#3388ff");

            migrationBuilder.AddColumn<string>(
                name: "Color",
                table: "Lines",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "#3388ff");

            migrationBuilder.AddColumn<string>(
                name: "Color",
                table: "Polygons",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "#3388ff");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "Color", table: "Points");
            migrationBuilder.DropColumn(name: "Color", table: "Lines");
            migrationBuilder.DropColumn(name: "Color", table: "Polygons");
        }
    }
}
