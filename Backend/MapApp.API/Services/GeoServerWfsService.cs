using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using MapApp.API.DTOs;
using MapApp.API.Options;
using MapApp.API.Services.Interfaces;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;

namespace MapApp.API.Services
{
    /// <summary>
    /// GeoServer WFS GetFeature isteklerini HttpClient ile yürütür (harita tıklama etkileşimi).
    /// </summary>
    public class GeoServerWfsService : IGeoServerWfsService
    {
        private readonly HttpClient _httpClient;
        private readonly GeoServerOptions _options;
        private readonly ILogger<GeoServerWfsService> _logger;

        public GeoServerWfsService(
            HttpClient httpClient,
            IOptions<GeoServerOptions> options,
            ILogger<GeoServerWfsService> logger)
        {
            _httpClient = httpClient;
            _options = options.Value;
            _logger = logger;
        }

        /// <inheritdoc />
        public async Task<WfsGeoJsonResponse> GetFeaturesInBboxAsync(
            int userId,
            double minX,
            double minY,
            double maxX,
            double maxY,
            CancellationToken cancellationToken = default)
        {
            var typeNames = new[]
            {
                _options.GetTypeName(_options.PointLayer),
                _options.GetTypeName(_options.LineLayer),
                _options.GetTypeName(_options.PolygonLayer),
            };

            var cqlFilter = BuildUserFilter(
                userId,
                typeNames.Length,
                minX,
                minY,
                maxX,
                maxY);
            var geoJson = await FetchGeoJsonAsync(
                typeNames,
                cqlFilter,
                count: _options.MaxFeaturesPerClick,
                cancellationToken);

            return ParseGeoJsonResponse(geoJson);
        }

        /// <inheritdoc />
        public async Task<WfsGeoJsonResponse> GetFeaturesByCqlAsync(
            string typeName,
            string cqlFilter,
            int maxFeatures = 100,
            CancellationToken cancellationToken = default)
        {
            var geoJson = await FetchGeoJsonAsync(
                new[] { typeName },
                cqlFilter,
                count: maxFeatures,
                cancellationToken);

            return ParseGeoJsonResponse(geoJson);
        }

        private async Task<string> FetchGeoJsonAsync(
            IReadOnlyCollection<string> typeNames,
            string cqlFilter,
            int? count,
            CancellationToken cancellationToken)
        {
            // Uzun CQL / WKT için POST + form-urlencoded — URL uzunluk limiti ve encoding güvenli.
            // FormUrlEncodedContent değerleri Uri.EscapeDataString ile encode eder.
            var form = new Dictionary<string, string>
            {
                ["service"] = "WFS",
                ["version"] = "2.0.0",
                ["request"] = "GetFeature",
                ["typeName"] = string.Join(",", typeNames),
                ["outputFormat"] = "application/json",
                ["srsName"] = "EPSG:3857",
                ["CQL_FILTER"] = cqlFilter ?? string.Empty,
                ["_t"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                    .ToString(CultureInfo.InvariantCulture),
            };

            if (count.HasValue)
                form["count"] = count.Value.ToString(CultureInfo.InvariantCulture);

            using var content = new FormUrlEncodedContent(form);
            content.Headers.ContentType = new MediaTypeHeaderValue("application/x-www-form-urlencoded")
            {
                CharSet = "utf-8",
            };

            _logger.LogDebug(
                "GeoServer WFS POST. Url={Url}, TypeNames={TypeNames}, CqlLength={CqlLength}",
                _options.OwsUrl,
                string.Join(",", typeNames),
                cqlFilter?.Length ?? 0);

            using var response = await _httpClient.PostAsync(_options.OwsUrl, content, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                // Fallback: bazı GeoServer kurulumları form POST kabul etmezse GET dene (kısa filtreler)
                if (ShouldRetryAsGet(cqlFilter))
                {
                    _logger.LogWarning(
                        "GeoServer WFS POST başarısız ({Status}); kısa filtre için GET deneniyor.",
                        (int)response.StatusCode);
                    return await FetchGeoJsonViaGetAsync(
                        typeNames,
                        cqlFilter ?? string.Empty,
                        count,
                        cancellationToken);
                }

                _logger.LogError(
                    "GeoServer WFS hatası. Status: {Status}, Body: {Body}",
                    (int)response.StatusCode,
                    body.Length > 2000 ? body[..2000] : body);
                throw new GeoServerWfsException(
                    $"GeoServer WFS isteği başarısız oldu ({(int)response.StatusCode}).",
                    body);
            }

            return body;
        }

        /// <summary>
        /// Kısa CQL için GET yedek yolu — QueryHelpers ile güvenli URL encoding.
        /// </summary>
        private async Task<string> FetchGeoJsonViaGetAsync(
            IReadOnlyCollection<string> typeNames,
            string cqlFilter,
            int? count,
            CancellationToken cancellationToken)
        {
            var query = new Dictionary<string, string?>
            {
                ["service"] = "WFS",
                ["version"] = "2.0.0",
                ["request"] = "GetFeature",
                ["typeName"] = string.Join(",", typeNames),
                ["outputFormat"] = "application/json",
                ["srsName"] = "EPSG:3857",
                // QueryHelpers.AddQueryString değerleri URL-encode eder
                ["CQL_FILTER"] = cqlFilter,
                ["_t"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                    .ToString(CultureInfo.InvariantCulture),
            };

            if (count.HasValue)
                query["count"] = count.Value.ToString(CultureInfo.InvariantCulture);

            var url = QueryHelpers.AddQueryString(_options.OwsUrl, query);

            using var response = await _httpClient.GetAsync(url, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);

            if (!response.IsSuccessStatusCode)
            {
                _logger.LogError(
                    "GeoServer WFS GET hatası. Status: {Status}, Body: {Body}",
                    (int)response.StatusCode,
                    body.Length > 2000 ? body[..2000] : body);
                throw new GeoServerWfsException(
                    $"GeoServer WFS isteği başarısız oldu ({(int)response.StatusCode}).",
                    body);
            }

            return body;
        }

        private static bool ShouldRetryAsGet(string? cqlFilter) =>
            string.IsNullOrEmpty(cqlFilter) || cqlFilter.Length < 1500;

        private static WfsGeoJsonResponse ParseGeoJsonResponse(string geoJson)
        {
            var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
            return JsonSerializer.Deserialize<WfsGeoJsonResponse>(geoJson, options)
                   ?? new WfsGeoJsonResponse();
        }

        private static string BuildUserFilter(
            int userId,
            int layerCount,
            double minX,
            double minY,
            double maxX,
            double maxY)
        {
            var minXStr = minX.ToString(CultureInfo.InvariantCulture);
            var minYStr = minY.ToString(CultureInfo.InvariantCulture);
            var maxXStr = maxX.ToString(CultureInfo.InvariantCulture);
            var maxYStr = maxY.ToString(CultureInfo.InvariantCulture);

            var singleFilter =
                $"user_id={userId} AND is_deleted=false AND BBOX(geom, {minXStr}, {minYStr}, {maxXStr}, {maxYStr}, 'EPSG:3857')";
            return string.Join(";", Enumerable.Repeat(singleFilter, layerCount));
        }
    }
}
