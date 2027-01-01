import { Fill, Icon, Stroke, Style, Text } from 'ol/style'
import { POI_DEFAULT_COLOR } from '../components/PoiSavePopup'

/** Ana kategori → pin renkleri */
export const POI_CATEGORY_COLORS = {
  egitim: '#3b82f6',
  saglik: '#ef4444',
  'yeme-icme': '#f97316',
  alisveris: '#a855f7',
  ulasim: '#06b6d4',
  kamu: '#64748b',
  spor: '#22c55e',
  turizm: '#eab308',
  finans: '#10b981',
  din: '#8b5cf6',
  hizmet: '#ec4899',
  default: POI_DEFAULT_COLOR || '#0f172a',
}

export function normalizeCategoryKey(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .trim()
}

/** CategoryName / CategoryPath → kök kategori anahtarı */
export function resolvePoiCategoryKey(categoryName, categoryPath) {
  const haystack = normalizeCategoryKey(`${categoryPath || ''} ${categoryName || ''}`)
  if (!haystack) return 'default'

  const keys = [
    'egitim',
    'saglik',
    'yeme-icme',
    'yeme icme',
    'alisveris',
    'ulasim',
    'kamu',
    'spor',
    'turizm',
    'finans',
    'din',
    'hizmet',
  ]

  for (const key of keys) {
    if (haystack.includes(key)) {
      return key === 'yeme icme' ? 'yeme-icme' : key
    }
  }
  return 'default'
}

export function resolvePoiCategoryColor(categoryName, categoryPath) {
  const key = resolvePoiCategoryKey(categoryName, categoryPath)
  return POI_CATEGORY_COLORS[key] || POI_CATEGORY_COLORS.default
}

function svgUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function makePinSvg(fill, symbolPaths) {
  return svgUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40">
  <path d="M16 0C8.3 0 2 6.3 2 14c0 9.5 12.2 24.6 13.1 25.6a1.2 1.2 0 0 0 1.8 0C17.8 38.6 30 23.5 30 14 30 6.3 23.7 0 16 0z" fill="${fill}" stroke="#fff" stroke-width="1.5"/>
  <circle cx="16" cy="14" r="7.2" fill="#fff" fill-opacity="0.95"/>
  <g transform="translate(10,8) scale(0.5)" fill="${fill}">
    ${symbolPaths}
  </g>
</svg>`.trim())
}

const SYMBOLS = {
  egitim: '<path d="M12 3L1 9l11 6 9-4.91V17h2V9L12 3z"/><path d="M5 13.18V17c0 1.66 3.13 3 7 3s7-1.34 7-3v-3.82"/>',
  saglik: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6V4z"/>',
  'yeme-icme': '<path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"/>',
  alisveris: '<path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 20 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z"/>',
  ulasim: '<path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z"/>',
  kamu: '<path d="M12 1L3 5v2h18V5L12 1zM5 9v10H3v2h18v-2h-2V9H5zm2 10V9h2v10H7zm4 0V9h2v10h-2zm4 0V9h2v10h-2z"/>',
  spor: '<path d="M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z"/>',
  turizm: '<path d="M12 2l-5.5 9h11L12 2zm0 3.84L13.93 9h-3.86L12 5.84zM17.5 13c-1.93 0-3.5 1.57-3.5 3.5 0 2.43 3.5 5.5 3.5 5.5s3.5-3.07 3.5-5.5c0-1.93-1.57-3.5-3.5-3.5zm0 5.1c-.88 0-1.6-.71-1.6-1.6s.72-1.6 1.6-1.6 1.6.71 1.6 1.6-.71 1.6-1.6 1.6zM7 13H2v9h5v-9z"/>',
  finans: '<path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/>',
  din: '<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/>',
  hizmet: '<path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z"/>',
  default: '<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/>',
}

const ICON_CACHE = {}

function getPoiIconSrc(categoryKey) {
  const key = POI_CATEGORY_COLORS[categoryKey] ? categoryKey : 'default'
  if (!ICON_CACHE[key]) {
    const fill = POI_CATEGORY_COLORS[key] || POI_CATEGORY_COLORS.default
    ICON_CACHE[key] = makePinSvg(fill, SYMBOLS[key] || SYMBOLS.default)
  }
  return ICON_CACHE[key]
}

/**
 * Kategoriye özel Icon stil + POI adı etiketi (WFS yakın zoom).
 * İkon mantığı değişmez; poiName doluysa ikonun altına etiket eklenir.
 */
export function createPoiPointStyle(categoryName = '', categoryPath = '', poiName = '') {
  const key = resolvePoiCategoryKey(categoryName, categoryPath)
  const label = String(poiName || '').trim()

  return new Style({
    image: new Icon({
      src: getPoiIconSrc(key),
      scale: 1,
      anchor: [0.5, 1],
      anchorXUnits: 'fraction',
      anchorYUnits: 'fraction',
      declutterMode: 'obstacle',
    }),
    text: label
      ? new Text({
          text: label,
          font: 'bold 12px Arial, sans-serif',
          fill: new Fill({ color: '#333333' }),
          stroke: new Stroke({ color: '#FFFFFF', width: 3 }),
          offsetY: 20,
          textAlign: 'center',
          textBaseline: 'top',
          placement: 'point',
          overflow: true,
          declutterMode: 'declutter',
        })
      : undefined,
    declutterMode: 'declutter',
  })
}
