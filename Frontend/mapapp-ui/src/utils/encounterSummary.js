/**
 * Mekansal analiz yanıtından kullanıcıya gösterilecek özet metni üretir.
 * Sıfır olan tipler metne dahil edilmez; toplam sıfırsa null döner.
 */
export function formatEncounterSummary(analysis) {
  if (!analysis) return null

  const parts = []
  const pointCount = analysis.encounteredPointCount ?? 0
  const lineCount = analysis.encounteredLineCount ?? 0
  const polygonCount = analysis.encounteredPolygonCount ?? 0
  const poiCount = analysis.encounteredPoiCount ?? 0

  if (pointCount > 0) parts.push(`${pointCount} nokta`)
  if (lineCount > 0) parts.push(`${lineCount} çizgi`)
  if (polygonCount > 0) parts.push(`${polygonCount} poligon`)
  if (poiCount > 0) parts.push(`${poiCount} POI`)

  if (parts.length === 0) return null

  const joined = parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(', ')} ve ${parts.slice(-1)[0]}`

  return `${joined} bulundu`
}

/**
 * Geometri tipine göre kesişim önizleme cümlesinin bağlam ifadesini döner.
 */
export function getEncounterContextLabel(geometryType) {
  switch (geometryType) {
    case 'Point':
      return 'Bu noktanın kesiştiği alanda'
    case 'LineString':
    case 'Line':
      return 'Bu çizginin kesiştiği alanda'
    case 'Polygon':
      return 'Bu poligonun içinde'
    default:
      return 'Bu geometrinin kesiştiği alanda'
  }
}

/**
 * Modal için tam cümle: "Bu poligonun içinde 3 adet nesne bulunmaktadır."
 */
export function formatEncounterPreviewSentence(analysis, geometryType) {
  if (!analysis) return null

  const total =
    (analysis.encounteredPointCount ?? 0)
    + (analysis.encounteredLineCount ?? 0)
    + (analysis.encounteredPolygonCount ?? 0)
    + (analysis.encounteredPoiCount ?? 0)

  if (total === 0) return null

  const context = getEncounterContextLabel(geometryType)
  return `${context} ${total} adet nesne bulunmaktadır.`
}
