using System.ComponentModel.DataAnnotations.Schema;

using MapApp.API.Models.Common;

using NetTopologySuite.Geometries;



namespace MapApp.API.Models

{

    /// <summary>

    /// Ulaşım durağı — PostGIS Point (EPSG:4326) ile saklanır.

    /// Her durak tek bir TransportRoute'a aittir (N:1).

    /// </summary>

    [Table("transport_stations")]

    public class TransportStation : BaseEntity

    {

        /// <summary>Durak görünen adı.</summary>

        public string Name { get; set; } = string.Empty;



        /// <summary>Bağlı güzergah kimliği.</summary>

        public int TransportRouteId { get; set; }



        /// <summary>Güzergah navigasyonu.</summary>

        public TransportRoute TransportRoute { get; set; } = default!;



        /// <summary>Güzergah içindeki durak sırası (0 veya 1 tabanlı; istemci belirler).</summary>

        public int OrderIndex { get; set; }



        /// <summary>Durak konumu — PostGIS Point, SRID 4326.</summary>

        public Point Geom { get; set; } = default!;



        /// <summary>Kaydı oluşturan kullanıcı kimliği.</summary>

        public int? CreatedByUserId { get; set; }



        /// <summary>Son güncelleyen kullanıcı kimliği.</summary>

        public int? ModifiedByUserId { get; set; }

    }

}


