/**
 * Varsayılan kısayollar — e.code formatında (KeyQ, Shift+KeyT vb.)
 * e.key yerine code kullanımı klavye düzeni değişse bile tutarlılık sağlar.
 */
export const DEFAULT_KEYBINDS = {
  openSidebar: 'KeyA',
  drawPoint: 'KeyQ',
  drawLine: 'KeyW',
  drawPolygon: 'KeyE',
  openAnalysis: 'KeyT',
  clearAnalysis: 'Shift+KeyT',
  copyFeature: 'Ctrl+KeyC',
  undoLastPoint: 'Ctrl+KeyZ',
}

/** Ayarlar sayfasında gösterilecek eylem etiketleri */
export const KEYBIND_LABELS = {
  openSidebar: 'Arşiv Panelini Aç/Kapat',
  drawPoint: 'Nokta Çiz',
  drawLine: 'Çizgi Çiz',
  drawPolygon: 'Poligon Çiz',
  openAnalysis: 'Analiz Poligonu Çiz',
  clearAnalysis: 'Analizleri Temizle',
  copyFeature: 'Çizimi Kopyala',
  undoLastPoint: 'Son Köşeyi Geri Al',
}

/**
 * KeyboardEvent'ten code tabanlı kısayol dizesi üretir.
 * Örn: KeyQ, Shift+KeyT, Ctrl+KeyS
 */
export function formatCodeFromEvent(event) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) {
    return null
  }

  const parts = []
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  parts.push(event.code)

  return parts.join('+')
}

/** Olayın belirtilen code tabanlı kısayola eşleşip eşleşmediğini kontrol eder */
export function eventMatchesKeybind(event, binding) {
  if (!binding) return false
  const formatted = formatCodeFromEvent(event)
  if (!formatted) return false
  return formatted === binding
}

/**
 * Code tabanlı kısayolu kullanıcıya okunabilir metne çevirir.
 * KeyQ → Q, Shift+KeyT → Shift+T
 */
export function formatKeybindDisplay(binding) {
  if (!binding) return '—'

  return binding
    .split('+')
    .map((part) => {
      if (part.startsWith('Key') && part.length === 4) return part.slice(3)
      if (part.startsWith('Digit')) return part.slice(5)
      return part
    })
    .join('+')
}

/** Input/textarea/contenteditable odakta mı — kısayollar bu durumda bloklanır */
export function isEditableTarget(element) {
  if (!element) return false
  const tag = element.tagName?.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if (element.isContentEditable) return true
  return false
}
