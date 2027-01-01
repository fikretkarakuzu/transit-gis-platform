namespace MapApp.API.Options
{
    /// <summary>OSRM tablo / rota motoru ayarları.</summary>
    public class OsrmOptions
    {
        public const string SectionName = "Osrm";

        /// <summary>Yürüme profili tablo API kökü (örn. http://localhost:5001/table/v1/foot).</summary>
        public string FootTableBaseUrl { get; set; } = "http://localhost:5001/table/v1/foot";

        /// <summary>Araç / gelecekte transit profili tablo API kökü.</summary>
        public string DrivingTableBaseUrl { get; set; } = "http://localhost:5000/table/v1/driving";
    }
}
