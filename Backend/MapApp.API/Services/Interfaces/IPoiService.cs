using MapApp.API.DTOs;
using MapApp.API.Services;

namespace MapApp.API.Services.Interfaces
{
    /// <summary>
    /// POI kategori ağacı ve POI CRUD iş mantığı sözleşmesi.
    /// </summary>
    public interface IPoiService
    {
        Task<MapServiceResult<List<PoiCategoryTreeDto>>> GetCategoryTreeAsync();
        Task<MapServiceResult<PoiCategoryDto>> CreateCategoryAsync(CreatePoiCategoryRequest request);
        Task<MapServiceResult<PoiCategoryDto>> UpdateCategoryAsync(int id, UpdatePoiCategoryRequest request);
        Task<MapServiceResult<string>> DeleteCategoryAsync(int id);

        /// <summary>Tüm yetkili roller için tam POI listesi (kullanıcı filtresi yok).</summary>
        Task<MapServiceResult<List<PoiDto>>> GetPoisAsync();

        /// <summary>Tek POI detayı — okuma tüm yetkili rollere açıktır.</summary>
        Task<MapServiceResult<PoiDto>> GetPoiByIdAsync(int id);

        /// <summary>POI oluşturur. actorUserId JWT'den gelir ve kaydın sahibi olur.</summary>
        Task<MapServiceResult<PoiDto>> CreatePoiAsync(CreatePoiRequest request, int actorUserId);

        /// <summary>
        /// POI günceller. actorUserId JWT'den gelir; cbsadmin serbest, cbsoperator yalnız kendi kaydı.
        /// </summary>
        Task<MapServiceResult<PoiDto>> UpdatePoiAsync(int id, UpdatePoiRequest request, int actorUserId);

        /// <summary>
        /// POI soft-delete. actorUserId JWT'den gelir; cbsadmin serbest, cbsoperator yalnız kendi kaydı.
        /// </summary>
        Task<MapServiceResult<string>> DeletePoiAsync(int id, int actorUserId);

        /// <summary>Ad veya kategori adına göre ILIKE arama (hafif DTO).</summary>
        Task<MapServiceResult<List<PoiSearchResultDto>>> SearchPoisAsync(string query);
    }
}
