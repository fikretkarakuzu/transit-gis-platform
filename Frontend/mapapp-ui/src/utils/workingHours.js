/**
 * 7 günlük mesai saatleri yardımcıları.
 * JSON format: {"Pazartesi":{"isClosed":false,"open":"08:00","close":"17:00"},...}
 */

export const WEEK_DAYS = [
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
  'Pazar',
]

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const LEGACY_RANGE_RE = /^\s*(\d{1,2})(?:[:.](\d{1,2}))?\s*[-–—]\s*(\d{1,2})(?:[:.](\d{1,2}))?\s*$/

function pad2(n) {
  return String(n).padStart(2, '0')
}

function createDay(overrides = {}) {
  return {
    isClosed: false,
    open: '09:00',
    close: '18:00',
    ...overrides,
  }
}

/** Varsayılan haftalık program (Pzt–Paz 09:00–18:00). */
export function createDefaultWeekSchedule() {
  return Object.fromEntries(WEEK_DAYS.map((day) => [day, createDay()]))
}

function parseLegacyRange(raw) {
  const match = String(raw ?? '').trim().match(LEGACY_RANGE_RE)
  if (!match) return null

  const startH = Number(match[1])
  const startM = match[2] === undefined || match[2] === '' ? 0 : Number(match[2])
  const endH = Number(match[3])
  const endM = match[4] === undefined || match[4] === '' ? 0 : Number(match[4])

  if (
    !Number.isInteger(startH) || !Number.isInteger(startM)
    || !Number.isInteger(endH) || !Number.isInteger(endM)
    || startH < 0 || startH > 23 || startM < 0 || startM > 59
    || endH < 0 || endH > 23 || endM < 0 || endM > 59
  ) {
    return null
  }

  return {
    open: `${pad2(startH)}:${pad2(startM)}`,
    close: `${pad2(endH)}:${pad2(endM)}`,
  }
}

/**
 * Ham string/JSON → haftalık UI state.
 * Eski "08:00-17:00" formatını tüm günlere yayar.
 */
export function parseWorkingHours(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return createDefaultWeekSchedule()

  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text)
      const week = createDefaultWeekSchedule()
      for (const day of WEEK_DAYS) {
        const src = parsed?.[day]
        if (!src || typeof src !== 'object') continue
        const isClosed = Boolean(src.isClosed)
        week[day] = {
          isClosed,
          open: isClosed ? '' : String(src.open ?? '').trim(),
          close: isClosed ? '' : String(src.close ?? '').trim(),
        }
      }
      return week
    } catch {
      return createDefaultWeekSchedule()
    }
  }

  const legacy = parseLegacyRange(text)
  if (legacy) {
    return Object.fromEntries(
      WEEK_DAYS.map((day) => [day, createDay({ open: legacy.open, close: legacy.close })]),
    )
  }

  return createDefaultWeekSchedule()
}

/** Haftalık state → backend JSON string. */
export function serializeWorkingHours(week) {
  const payload = {}
  for (const day of WEEK_DAYS) {
    const row = week?.[day] ?? createDay({ isClosed: true, open: '', close: '' })
    if (row.isClosed) {
      payload[day] = { isClosed: true, open: '', close: '' }
    } else {
      payload[day] = {
        isClosed: false,
        open: String(row.open ?? '').trim(),
        close: String(row.close ?? '').trim(),
      }
    }
  }
  return JSON.stringify(payload)
}

/**
 * Haftalık programı doğrular.
 * @returns {{ ok: boolean, value?: string, error?: string }}
 */
export function normalizeWorkingHours(weekOrRaw) {
  const week = typeof weekOrRaw === 'string'
    ? parseWorkingHours(weekOrRaw)
    : (weekOrRaw ?? createDefaultWeekSchedule())

  for (const day of WEEK_DAYS) {
    const row = week[day]
    if (!row) {
      return { ok: false, error: `${day} günü eksik.` }
    }
    if (row.isClosed) continue

    const open = String(row.open ?? '').trim()
    const close = String(row.close ?? '').trim()

    if (!open && !close) continue

    if (!TIME_RE.test(open) || !TIME_RE.test(close)) {
      return {
        ok: false,
        error: `${day}: açılış/kapanış HH:mm formatında olmalıdır.`,
      }
    }
  }

  return { ok: true, value: serializeWorkingHours(week) }
}

/** Özet metin (tablo / popup). */
export function formatWorkingHoursSummary(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return '—'

  const week = parseWorkingHours(text)
  const parts = WEEK_DAYS.map((day) => {
    const row = week[day]
    if (row.isClosed) return `${day.slice(0, 3)}: Kapalı`
    if (!row.open && !row.close) return `${day.slice(0, 3)}: —`
    return `${day.slice(0, 3)}: ${row.open}-${row.close}`
  })
  return parts.join(' · ')
}

/** @deprecated Eski tek satır sanitizer — geriye dönük importlar için. */
export function sanitizeWorkingHoursInput(input) {
  return String(input ?? '')
}
