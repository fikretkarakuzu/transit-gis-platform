/** Kullanıcı çizim ve ısı haritası tercihleri için varsayılanlar */
export const DEFAULT_USER_PREFERENCES = {
  defaultDrawColor: '#3388ff',
  isContinuousDrawing: false,
  useCrosshairCursor: false,
  heatmapShortcut: 'h',
  isClusteringEnabled: false,
  showMeasurements: true,
}

/** API yanıtındaki preferences nesnesini normalize eder */
export function normalizeUserPreferences(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_USER_PREFERENCES }
  }

  const shortcut = String(raw.heatmapShortcut ?? raw.HeatmapShortcut ?? 'h').trim().toLowerCase()

  return {
    defaultDrawColor: raw.defaultDrawColor ?? raw.DefaultDrawColor ?? DEFAULT_USER_PREFERENCES.defaultDrawColor,
    isContinuousDrawing: Boolean(raw.isContinuousDrawing ?? raw.IsContinuousDrawing),
    useCrosshairCursor: Boolean(raw.useCrosshairCursor ?? raw.UseCrosshairCursor),
    heatmapShortcut: shortcut.length === 1 ? shortcut : DEFAULT_USER_PREFERENCES.heatmapShortcut,
    isClusteringEnabled: Boolean(raw.isClusteringEnabled ?? raw.IsClusteringEnabled),
    showMeasurements: raw.showMeasurements !== undefined
      ? Boolean(raw.showMeasurements ?? raw.ShowMeasurements)
      : (raw.ShowMeasurements !== undefined ? Boolean(raw.ShowMeasurements) : DEFAULT_USER_PREFERENCES.showMeasurements),
  }
}
