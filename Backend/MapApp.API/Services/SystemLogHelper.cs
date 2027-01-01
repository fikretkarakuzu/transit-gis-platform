using System.Text.Json;
using MapApp.API.Models.Entities;
using NetTopologySuite.Geometries;

namespace MapApp.API.Services
{
    /// <summary>SystemLog kayıtları için geometri koordinat serileştirme ve ActionType eşlemesi.</summary>
    internal static class SystemLogHelper
    {
        public static string MapGeometryActionType(string geometryType) => geometryType switch
        {
            "Point" => "Point",
            "LineString" => "Line",
            "Polygon" => "Polygon",
            "Poi" or "POI" => "Poi",
            _ => geometryType,
        };

        public static string BuildGeometryActionName(string verb, string geometryType) => geometryType switch
        {
            "Point" => $"Nokta {verb}",
            "LineString" => $"Çizgi {verb}",
            "Polygon" => $"Poligon {verb}",
            "Poi" or "POI" => $"POI {verb}",
            _ => $"Çizim {verb}",
        };

        public static string? SerializeCoordinates(Geometry? geometry)
        {
            if (geometry == null)
                return null;

            try
            {
                var pairs = new List<double[]>();

                switch (geometry)
                {
                    case Point point:
                        pairs.Add(new[] { point.X, point.Y });
                        break;

                    case LineString line:
                        foreach (var coordinate in line.Coordinates)
                            pairs.Add(new[] { coordinate.X, coordinate.Y });
                        break;

                    case Polygon polygon:
                        foreach (var coordinate in polygon.ExteriorRing.Coordinates)
                            pairs.Add(new[] { coordinate.X, coordinate.Y });
                        break;

                    default:
                        return null;
                }

                return JsonSerializer.Serialize(pairs);
            }
            catch
            {
                return null;
            }
        }

        public static SystemLog CreateGeometryLog(
            string actionName,
            string geometryType,
            string username,
            string? geometryName,
            string? colorCode,
            Geometry? geometry) => new()
        {
            ActionType = MapGeometryActionType(geometryType),
            ActionName = actionName,
            Username = username,
            GeometryName = geometryName,
            ColorCode = colorCode,
            Coordinates = SerializeCoordinates(geometry),
            CreatedAt = DateTime.UtcNow,
        };

        /// <summary>
        /// Ulaşım / simülasyon gibi geometri dışı aktivite logları.
        /// </summary>
        public static SystemLog CreateActivityLog(
            string actionType,
            string actionName,
            string username,
            string? entityName = null,
            string? colorCode = null,
            Geometry? geometry = null) => new()
        {
            ActionType = actionType,
            ActionName = actionName,
            Username = username,
            GeometryName = entityName,
            ColorCode = colorCode,
            Coordinates = SerializeCoordinates(geometry),
            CreatedAt = DateTime.UtcNow,
        };
    }
}
