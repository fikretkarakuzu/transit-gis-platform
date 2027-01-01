using MapApp.API.DTOs;



namespace MapApp.API.Services.Interfaces

{

    /// <summary>Ulaşım güzergahı / durak iş mantığı.</summary>

    public interface ITransportService

    {

        /// <summary>

        /// Güzergah + durakları tek transaction ile kaydeder (bulk / sepet).

        /// </summary>

        Task<MapServiceResult<RouteResponse>> CreateRouteBulkAsync(

            RouteBulkCreateRequest request,

            int? actorUserId = null);



        /// <summary>

        /// Silinmemiş güzergahları duraklarıyla (OrderIndex sıralı) döner.

        /// </summary>

        Task<MapServiceResult<List<RouteResponse>>> GetAllRoutesAsync();



        /// <summary>

        /// Mevcut güzergaha tekil durak ekler.

        /// OrderIndex verilmezse sona ekler; verilirse araya yerleştirip sonraki durakları kaydırır.

        /// </summary>

        Task<MapServiceResult<StationResponse>> AddStationAsync(

            StationCreateRequest request,

            int? actorUserId = null);



        /// <summary>

        /// Güzergah duraklarının OrderIndex değerlerini verilen ID sırasına göre günceller.

        /// </summary>

        Task<MapServiceResult<RouteResponse>> ReorderStationsAsync(

            int routeId,

            RouteReorderRequest request,

            int? actorUserId = null);



        /// <summary>Tek güzergahı duraklarıyla döner.</summary>

        Task<MapServiceResult<RouteResponse>> GetRouteByIdAsync(int routeId);



        /// <summary>

        /// Güzergah adı/renk + durak ekleme/güncelleme/silme/sıralama — tek transaction.

        /// </summary>

        Task<MapServiceResult<RouteResponse>> UpdateRouteFullAsync(

            int routeId,

            RouteFullUpdateRequest request,

            int? actorUserId = null);



        /// <summary>Durak soft-delete.</summary>

        Task<MapServiceResult<object>> DeleteStationAsync(int stationId, int? actorUserId = null);



        /// <summary>Güzergah soft-delete — bağlı duraklar da soft-delete edilir.</summary>

        Task<MapServiceResult<object>> DeleteRouteAsync(int routeId, int? actorUserId = null);



        /// <summary>

        /// OSRM'den gelen LineString geometrisini güzergahın OsrmRouteGeom kolonuna kaydeder.

        /// </summary>

        Task<MapServiceResult<object>> UpdateOsrmRouteAsync(

            int routeId,

            UpdateOsrmRouteRequest request,

            int? actorUserId = null);

    }

}


