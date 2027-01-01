using System.Security.Claims;
using MapApp.API.Constants;
using MapApp.API.Data;
using MapApp.API.Services;
using MapApp.API.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace MapApp.API.Hubs
{
    /// <summary>
    /// Canlı araç simülasyonu — güzergah bazlı SignalR grupları.
    /// Admin yayınlar; kullanıcılar JoinRouteGroup ile odaya katılıp dinler.
    /// </summary>
    [Authorize]
    public class SimulationHub : Hub
    {
        private readonly IAdminService _adminService;
        private readonly AppDbContext _context;
        private readonly ILogger<SimulationHub> _logger;

        public SimulationHub(
            IAdminService adminService,
            AppDbContext context,
            ILogger<SimulationHub> logger)
        {
            _adminService = adminService;
            _context = context;
            _logger = logger;
        }

        /// <summary>Client'ı routeId grubuna ekler (takip / yayın odası).</summary>
        public async Task JoinRouteGroup(string routeId)
        {
            if (string.IsNullOrWhiteSpace(routeId))
                return;

            await Groups.AddToGroupAsync(Context.ConnectionId, routeId.Trim());
        }

        /// <summary>Client'ı routeId grubundan çıkarır.</summary>
        public async Task LeaveRouteGroup(string routeId)
        {
            if (string.IsNullOrWhiteSpace(routeId))
                return;

            await Groups.RemoveFromGroupAsync(Context.ConnectionId, routeId.Trim());
        }

        /// <summary>
        /// Admin simülasyonu başlatır: gruba katılır ve sistem logu yazar.
        /// </summary>
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task StartSimulation(string routeId)
        {
            if (string.IsNullOrWhiteSpace(routeId))
                return;

            var trimmed = routeId.Trim();
            await Groups.AddToGroupAsync(Context.ConnectionId, trimmed);
            await TryLogSimulationAsync(trimmed, started: true);
        }

        /// <summary>
        /// Admin anlık araç telemetrisini gruba yayınlar.
        /// ReceiveVehicleLocation(lon, lat, progress, speedKmh, nextStopName, distanceToNextMeters, timeToNextSeconds, totalEtaSeconds)
        /// </summary>
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task UpdateVehicleLocation(
            string routeId,
            double lon,
            double lat,
            double progress,
            double speedKmh,
            string nextStopName,
            double distanceToNextMeters,
            double timeToNextSeconds,
            double totalEtaSeconds)
        {
            if (string.IsNullOrWhiteSpace(routeId))
                return;

            await Clients.Group(routeId.Trim())
                .SendAsync(
                    "ReceiveVehicleLocation",
                    lon,
                    lat,
                    progress,
                    speedKmh,
                    nextStopName ?? string.Empty,
                    distanceToNextMeters,
                    timeToNextSeconds,
                    totalEtaSeconds);
        }

        /// <summary>
        /// Simülasyon durduğunda gruba SimulationStopped mesajı gönderir ve log yazar.
        /// </summary>
        [Authorize(Roles = RbacConstants.CbsWriteRoles)]
        public async Task StopSimulation(string routeId)
        {
            if (string.IsNullOrWhiteSpace(routeId))
                return;

            var trimmed = routeId.Trim();
            await Clients.Group(trimmed).SendAsync("SimulationStopped");
            await TryLogSimulationAsync(trimmed, started: false);
        }

        private async Task TryLogSimulationAsync(string routeId, bool started)
        {
            try
            {
                var username = Context.User?.FindFirstValue(ClaimTypes.Name)
                    ?? Context.User?.Identity?.Name
                    ?? "Bilinmeyen";

                var routeName = routeId;
                if (int.TryParse(routeId, out var id))
                {
                    var name = await _context.TransportRoutes
                        .AsNoTracking()
                        .Where(r => r.Id == id && !r.IsDeleted)
                        .Select(r => r.Name)
                        .FirstOrDefaultAsync();
                    if (!string.IsNullOrWhiteSpace(name))
                        routeName = name;
                }

                var actionName = started
                    ? $"{username} kullanıcısı '{routeName}' rotasında simülasyon başlattı"
                    : $"{username} kullanıcısı '{routeName}' rotasında simülasyonu durdurdu";

                await _adminService.AddSystemLogAsync(SystemLogHelper.CreateActivityLog(
                    actionType: "Simulation",
                    actionName: actionName,
                    username: username,
                    entityName: routeName));
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Simülasyon logu yazılamadı. RouteId: {RouteId}, Started: {Started}", routeId, started);
            }
        }
    }
}
