using System.ComponentModel.DataAnnotations.Schema;

using MapApp.API.Models.Common;

using NetTopologySuite.Geometries;



namespace MapApp.API.Models

{

    /// <summary>

    /// Ulaşım güzergahı — durakları gruplayan mantıksal kayıt.

    /// Fiziksel rota yalnızca OsrmRouteGeom ile saklanır (EPSG:4326).

    /// </summary>

    [Table("transport_routes")]

    public class TransportRoute : BaseEntity

    {

        /// <summary>Güzergah görünen adı.</summary>

        public string Name { get; set; } = string.Empty;



        /// <summary>Harita çizgi rengi — HEX (ör. #3388ff).</summary>

        public string Color { get; set; } = "#3388ff";



        /// <summary>

        /// OSRM ile üretilen gerçek yol geometrisi — PostGIS LineString, SRID 4326.

        /// Null olabilir (henüz OSRM rotası oluşturulmamış güzergahlar).

        /// </summary>

        public LineString? OsrmRouteGeom { get; set; }



        /// <summary>Kaydı oluşturan kullanıcı kimliği.</summary>

        public int? CreatedByUserId { get; set; }



        /// <summary>Son güncelleyen kullanıcı kimliği.</summary>

        public int? ModifiedByUserId { get; set; }



        /// <summary>Bu güzergaha bağlı duraklar (OrderIndex ile sıralanır).</summary>

        public ICollection<TransportStation> Stations { get; set; } = new List<TransportStation>();

    }

}


