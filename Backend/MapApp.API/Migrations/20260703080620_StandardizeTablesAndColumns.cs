using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace MapApp.API.Migrations
{
    /// <inheritdoc />
    public partial class StandardizeTablesAndColumns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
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

            migrationBuilder.DropPrimaryKey(
                name: "PK_Users",
                table: "Users");

            migrationBuilder.DropPrimaryKey(
                name: "PK_Polygons",
                table: "Polygons");

            migrationBuilder.DropPrimaryKey(
                name: "PK_Points",
                table: "Points");

            migrationBuilder.DropPrimaryKey(
                name: "PK_Lines",
                table: "Lines");

            migrationBuilder.RenameTable(
                name: "Users",
                newName: "users");

            migrationBuilder.RenameTable(
                name: "Polygons",
                newName: "polygon_datas");

            migrationBuilder.RenameTable(
                name: "Points",
                newName: "point_datas");

            migrationBuilder.RenameTable(
                name: "Lines",
                newName: "line_datas");

            migrationBuilder.RenameColumn(
                name: "Username",
                table: "users",
                newName: "username");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "users",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "PasswordHash",
                table: "users",
                newName: "password_hash");

            migrationBuilder.RenameColumn(
                name: "ModifiedDate",
                table: "users",
                newName: "modified_date");

            migrationBuilder.RenameColumn(
                name: "IsDeleted",
                table: "users",
                newName: "is_deleted");

            migrationBuilder.RenameColumn(
                name: "IsActive",
                table: "users",
                newName: "is_active");

            migrationBuilder.RenameColumn(
                name: "Name",
                table: "polygon_datas",
                newName: "name");

            migrationBuilder.RenameColumn(
                name: "Geom",
                table: "polygon_datas",
                newName: "geom");

            migrationBuilder.RenameColumn(
                name: "Color",
                table: "polygon_datas",
                newName: "color");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "polygon_datas",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "UserId",
                table: "polygon_datas",
                newName: "user_id");

            migrationBuilder.RenameColumn(
                name: "SessionId",
                table: "polygon_datas",
                newName: "session_id");

            migrationBuilder.RenameColumn(
                name: "ModifiedDate",
                table: "polygon_datas",
                newName: "modified_date");

            migrationBuilder.RenameColumn(
                name: "IsDeleted",
                table: "polygon_datas",
                newName: "is_deleted");

            migrationBuilder.RenameColumn(
                name: "IsActive",
                table: "polygon_datas",
                newName: "is_active");

            migrationBuilder.RenameIndex(
                name: "IX_Polygons_UserId",
                table: "polygon_datas",
                newName: "IX_polygon_datas_user_id");

            migrationBuilder.RenameColumn(
                name: "Name",
                table: "point_datas",
                newName: "name");

            migrationBuilder.RenameColumn(
                name: "Geom",
                table: "point_datas",
                newName: "geom");

            migrationBuilder.RenameColumn(
                name: "Color",
                table: "point_datas",
                newName: "color");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "point_datas",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "UserId",
                table: "point_datas",
                newName: "user_id");

            migrationBuilder.RenameColumn(
                name: "SessionId",
                table: "point_datas",
                newName: "session_id");

            migrationBuilder.RenameColumn(
                name: "ModifiedDate",
                table: "point_datas",
                newName: "modified_date");

            migrationBuilder.RenameColumn(
                name: "IsDeleted",
                table: "point_datas",
                newName: "is_deleted");

            migrationBuilder.RenameColumn(
                name: "IsActive",
                table: "point_datas",
                newName: "is_active");

            migrationBuilder.RenameIndex(
                name: "IX_Points_UserId",
                table: "point_datas",
                newName: "IX_point_datas_user_id");

            migrationBuilder.RenameColumn(
                name: "Name",
                table: "line_datas",
                newName: "name");

            migrationBuilder.RenameColumn(
                name: "Geom",
                table: "line_datas",
                newName: "geom");

            migrationBuilder.RenameColumn(
                name: "Color",
                table: "line_datas",
                newName: "color");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "line_datas",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "UserId",
                table: "line_datas",
                newName: "user_id");

            migrationBuilder.RenameColumn(
                name: "SessionId",
                table: "line_datas",
                newName: "session_id");

            migrationBuilder.RenameColumn(
                name: "ModifiedDate",
                table: "line_datas",
                newName: "modified_date");

            migrationBuilder.RenameColumn(
                name: "IsDeleted",
                table: "line_datas",
                newName: "is_deleted");

            migrationBuilder.RenameColumn(
                name: "IsActive",
                table: "line_datas",
                newName: "is_active");

            migrationBuilder.RenameIndex(
                name: "IX_Lines_UserId",
                table: "line_datas",
                newName: "IX_line_datas_user_id");

            migrationBuilder.AddColumn<DateTime>(
                name: "created_date",
                table: "polygon_datas",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            migrationBuilder.AddColumn<DateTime>(
                name: "created_date",
                table: "point_datas",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            migrationBuilder.AddColumn<DateTime>(
                name: "created_date",
                table: "line_datas",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            migrationBuilder.AddPrimaryKey(
                name: "PK_users",
                table: "users",
                column: "id");

            migrationBuilder.AddPrimaryKey(
                name: "PK_polygon_datas",
                table: "polygon_datas",
                column: "id");

            migrationBuilder.AddPrimaryKey(
                name: "PK_point_datas",
                table: "point_datas",
                column: "id");

            migrationBuilder.AddPrimaryKey(
                name: "PK_line_datas",
                table: "line_datas",
                column: "id");

            migrationBuilder.AddForeignKey(
                name: "FK_line_datas_users_user_id",
                table: "line_datas",
                column: "user_id",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_point_datas_users_user_id",
                table: "point_datas",
                column: "user_id",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_polygon_datas_users_user_id",
                table: "polygon_datas",
                column: "user_id",
                principalTable: "users",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_line_datas_users_user_id",
                table: "line_datas");

            migrationBuilder.DropForeignKey(
                name: "FK_point_datas_users_user_id",
                table: "point_datas");

            migrationBuilder.DropForeignKey(
                name: "FK_polygon_datas_users_user_id",
                table: "polygon_datas");

            migrationBuilder.DropPrimaryKey(
                name: "PK_users",
                table: "users");

            migrationBuilder.DropPrimaryKey(
                name: "PK_polygon_datas",
                table: "polygon_datas");

            migrationBuilder.DropPrimaryKey(
                name: "PK_point_datas",
                table: "point_datas");

            migrationBuilder.DropPrimaryKey(
                name: "PK_line_datas",
                table: "line_datas");

            migrationBuilder.DropColumn(
                name: "created_date",
                table: "polygon_datas");

            migrationBuilder.DropColumn(
                name: "created_date",
                table: "point_datas");

            migrationBuilder.DropColumn(
                name: "created_date",
                table: "line_datas");

            migrationBuilder.RenameTable(
                name: "users",
                newName: "Users");

            migrationBuilder.RenameTable(
                name: "polygon_datas",
                newName: "Polygons");

            migrationBuilder.RenameTable(
                name: "point_datas",
                newName: "Points");

            migrationBuilder.RenameTable(
                name: "line_datas",
                newName: "Lines");

            migrationBuilder.RenameColumn(
                name: "username",
                table: "Users",
                newName: "Username");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "Users",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "password_hash",
                table: "Users",
                newName: "PasswordHash");

            migrationBuilder.RenameColumn(
                name: "modified_date",
                table: "Users",
                newName: "ModifiedDate");

            migrationBuilder.RenameColumn(
                name: "is_deleted",
                table: "Users",
                newName: "IsDeleted");

            migrationBuilder.RenameColumn(
                name: "is_active",
                table: "Users",
                newName: "IsActive");

            migrationBuilder.RenameColumn(
                name: "name",
                table: "Polygons",
                newName: "Name");

            migrationBuilder.RenameColumn(
                name: "geom",
                table: "Polygons",
                newName: "Geom");

            migrationBuilder.RenameColumn(
                name: "color",
                table: "Polygons",
                newName: "Color");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "Polygons",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "user_id",
                table: "Polygons",
                newName: "UserId");

            migrationBuilder.RenameColumn(
                name: "session_id",
                table: "Polygons",
                newName: "SessionId");

            migrationBuilder.RenameColumn(
                name: "modified_date",
                table: "Polygons",
                newName: "ModifiedDate");

            migrationBuilder.RenameColumn(
                name: "is_deleted",
                table: "Polygons",
                newName: "IsDeleted");

            migrationBuilder.RenameColumn(
                name: "is_active",
                table: "Polygons",
                newName: "IsActive");

            migrationBuilder.RenameIndex(
                name: "IX_polygon_datas_user_id",
                table: "Polygons",
                newName: "IX_Polygons_UserId");

            migrationBuilder.RenameColumn(
                name: "name",
                table: "Points",
                newName: "Name");

            migrationBuilder.RenameColumn(
                name: "geom",
                table: "Points",
                newName: "Geom");

            migrationBuilder.RenameColumn(
                name: "color",
                table: "Points",
                newName: "Color");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "Points",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "user_id",
                table: "Points",
                newName: "UserId");

            migrationBuilder.RenameColumn(
                name: "session_id",
                table: "Points",
                newName: "SessionId");

            migrationBuilder.RenameColumn(
                name: "modified_date",
                table: "Points",
                newName: "ModifiedDate");

            migrationBuilder.RenameColumn(
                name: "is_deleted",
                table: "Points",
                newName: "IsDeleted");

            migrationBuilder.RenameColumn(
                name: "is_active",
                table: "Points",
                newName: "IsActive");

            migrationBuilder.RenameIndex(
                name: "IX_point_datas_user_id",
                table: "Points",
                newName: "IX_Points_UserId");

            migrationBuilder.RenameColumn(
                name: "name",
                table: "Lines",
                newName: "Name");

            migrationBuilder.RenameColumn(
                name: "geom",
                table: "Lines",
                newName: "Geom");

            migrationBuilder.RenameColumn(
                name: "color",
                table: "Lines",
                newName: "Color");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "Lines",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "user_id",
                table: "Lines",
                newName: "UserId");

            migrationBuilder.RenameColumn(
                name: "session_id",
                table: "Lines",
                newName: "SessionId");

            migrationBuilder.RenameColumn(
                name: "modified_date",
                table: "Lines",
                newName: "ModifiedDate");

            migrationBuilder.RenameColumn(
                name: "is_deleted",
                table: "Lines",
                newName: "IsDeleted");

            migrationBuilder.RenameColumn(
                name: "is_active",
                table: "Lines",
                newName: "IsActive");

            migrationBuilder.RenameIndex(
                name: "IX_line_datas_user_id",
                table: "Lines",
                newName: "IX_Lines_UserId");

            migrationBuilder.AddPrimaryKey(
                name: "PK_Users",
                table: "Users",
                column: "Id");

            migrationBuilder.AddPrimaryKey(
                name: "PK_Polygons",
                table: "Polygons",
                column: "Id");

            migrationBuilder.AddPrimaryKey(
                name: "PK_Points",
                table: "Points",
                column: "Id");

            migrationBuilder.AddPrimaryKey(
                name: "PK_Lines",
                table: "Lines",
                column: "Id");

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
    }
}
