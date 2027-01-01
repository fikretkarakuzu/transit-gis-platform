using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace MapApp.API.Services
{
    /// <summary>
    /// 7 günlük mesai JSON'unu doğrular ve kanonik string'e çevirir.
    /// Örn: {"Pazartesi":{"isClosed":false,"open":"08:00","close":"17:00"},...}
    /// Eski "08:00-17:00" formatı okunur ve tüm günlere yayılır.
    /// </summary>
    public static class WorkingHoursNormalizer
    {
        public static readonly string[] WeekDays =
        [
            "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"
        ];

        private static readonly Regex LegacyRangePattern = new(
            @"^\s*(\d{1,2})(?:[:.](\d{1,2}))?\s*[-–—]\s*(\d{1,2})(?:[:.](\d{1,2}))?\s*$",
            RegexOptions.Compiled | RegexOptions.CultureInvariant);

        private static readonly Regex TimePattern = new(
            @"^([01]\d|2[0-3]):([0-5]\d)$",
            RegexOptions.Compiled | RegexOptions.CultureInvariant);

        private static readonly JsonSerializerOptions JsonOptions = new()
        {
            PropertyNamingPolicy = null,
            DefaultIgnoreCondition = JsonIgnoreCondition.Never,
            WriteIndented = false,
        };

        /// <summary>
        /// Boş girdi → boş string (geçerli). Hatalı girdide errorMessage dolu döner.
        /// </summary>
        public static bool TryNormalize(string? input, out string normalized, out string? errorMessage)
        {
            normalized = string.Empty;
            errorMessage = null;

            var raw = (input ?? string.Empty).Trim();
            if (raw.Length == 0)
                return true;

            // Haftalık JSON
            if (raw.StartsWith('{'))
            {
                try
                {
                    using var doc = JsonDocument.Parse(raw);
                    if (doc.RootElement.ValueKind != JsonValueKind.Object)
                    {
                        errorMessage = "Mesai saatleri geçerli bir JSON nesnesi olmalıdır.";
                        return false;
                    }

                    var week = new Dictionary<string, DayHours>(StringComparer.Ordinal);
                    foreach (var day in WeekDays)
                    {
                        if (!doc.RootElement.TryGetProperty(day, out var dayEl)
                            || dayEl.ValueKind != JsonValueKind.Object)
                        {
                            errorMessage = $"Mesai saatlerinde \"{day}\" günü eksik veya geçersiz.";
                            return false;
                        }

                        if (!TryReadDay(dayEl, day, out var dayHours, out errorMessage))
                            return false;

                        week[day] = dayHours;
                    }

                    normalized = JsonSerializer.Serialize(week, JsonOptions);
                    return true;
                }
                catch (JsonException)
                {
                    errorMessage = "Mesai saatleri JSON formatı geçersiz.";
                    return false;
                }
            }

            // Eski tek aralık → tüm günlere uygula
            if (TryNormalizeLegacyRange(raw, out var open, out var close, out errorMessage))
            {
                var week = WeekDays.ToDictionary(
                    d => d,
                    _ => new DayHours { IsClosed = false, Open = open, Close = close },
                    StringComparer.Ordinal);
                normalized = JsonSerializer.Serialize(week, JsonOptions);
                errorMessage = null;
                return true;
            }

            return false;
        }

        private static bool TryReadDay(
            JsonElement dayEl,
            string dayName,
            out DayHours dayHours,
            out string? errorMessage)
        {
            dayHours = new DayHours();
            errorMessage = null;

            var isClosed = false;
            if (dayEl.TryGetProperty("isClosed", out var closedEl))
            {
                if (closedEl.ValueKind is JsonValueKind.True or JsonValueKind.False)
                    isClosed = closedEl.GetBoolean();
                else
                {
                    errorMessage = $"{dayName}: isClosed boolean olmalıdır.";
                    return false;
                }
            }

            var open = dayEl.TryGetProperty("open", out var openEl) && openEl.ValueKind == JsonValueKind.String
                ? (openEl.GetString() ?? string.Empty).Trim()
                : string.Empty;
            var close = dayEl.TryGetProperty("close", out var closeEl) && closeEl.ValueKind == JsonValueKind.String
                ? (closeEl.GetString() ?? string.Empty).Trim()
                : string.Empty;

            if (isClosed)
            {
                dayHours = new DayHours { IsClosed = true, Open = string.Empty, Close = string.Empty };
                return true;
            }

            if (string.IsNullOrEmpty(open) && string.IsNullOrEmpty(close))
            {
                dayHours = new DayHours { IsClosed = false, Open = string.Empty, Close = string.Empty };
                return true;
            }

            if (!TimePattern.IsMatch(open) || !TimePattern.IsMatch(close))
            {
                errorMessage = $"{dayName}: açılış/kapanış \"HH:mm\" formatında olmalıdır.";
                return false;
            }

            dayHours = new DayHours { IsClosed = false, Open = open, Close = close };
            return true;
        }

        private static bool TryNormalizeLegacyRange(
            string raw,
            out string open,
            out string close,
            out string? errorMessage)
        {
            open = string.Empty;
            close = string.Empty;
            errorMessage = null;

            var match = LegacyRangePattern.Match(raw);
            if (!match.Success)
            {
                errorMessage = "Mesai saati haftalık JSON veya \"08:00-17:00\" formatında olmalıdır.";
                return false;
            }

            if (!TryParsePart(match.Groups[1].Value, match.Groups[2].Value, out var startHour, out var startMinute))
            {
                errorMessage = "Başlangıç saati geçersiz (saat 0–23, dakika 0–59).";
                return false;
            }

            if (!TryParsePart(match.Groups[3].Value, match.Groups[4].Value, out var endHour, out var endMinute))
            {
                errorMessage = "Bitiş saati geçersiz (saat 0–23, dakika 0–59).";
                return false;
            }

            open = $"{startHour:D2}:{startMinute:D2}";
            close = $"{endHour:D2}:{endMinute:D2}";
            return true;
        }

        private static bool TryParsePart(string hourRaw, string minuteRaw, out int hour, out int minute)
        {
            hour = 0;
            minute = 0;

            if (!int.TryParse(hourRaw, out hour))
                return false;

            if (string.IsNullOrEmpty(minuteRaw))
                minute = 0;
            else if (!int.TryParse(minuteRaw, out minute))
                return false;

            return hour is >= 0 and <= 23 && minute is >= 0 and <= 59;
        }

        private sealed class DayHours
        {
            [JsonPropertyName("isClosed")]
            public bool IsClosed { get; set; }

            [JsonPropertyName("open")]
            public string Open { get; set; } = string.Empty;

            [JsonPropertyName("close")]
            public string Close { get; set; } = string.Empty;
        }
    }
}
