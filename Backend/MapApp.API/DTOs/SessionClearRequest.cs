using System.Text.Json.Serialization;

namespace MapApp.API.DTOs
{
    /// <summary>
    /// "Hepsini Sil" işlemi için gönderilen oturum temizleme isteği.
    /// Yalnızca belirtilen SessionId'ye ait çizimler soft-delete edilir.
    /// </summary>
    public class SessionClearRequest
    {
        /// <summary>JWT'den atanır; istemciden okunmaz.</summary>
        [JsonIgnore]
        public int UserId { get; set; }
        public string SessionId { get; set; } = string.Empty;
    }
}
