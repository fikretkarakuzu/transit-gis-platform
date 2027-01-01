namespace MapApp.API.DTOs
{
    /// <summary>
    /// Bir poligonun içindeki envanter geometrilerini (nokta/çizgi/poligon) WKT ve öznitelikleriyle döndürür.
    /// Frontend bu listeyi OpenLayers feature'larına çevirip haritaya ekler.
    /// </summary>
    public class InventoryInsidePolygonResponse
    {
        public List<ActiveDrawingItemDto> Drawings { get; set; } = new();
    }
}
