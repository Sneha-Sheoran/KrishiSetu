import type { MandiPriceRecord } from './types'

function cleanText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\s+/g, ' ').trim()
}

function cleanOptionalText(value: unknown): string | null {
  const cleaned = cleanText(value)
  if (!cleaned || cleaned === '-' || cleaned === '--' || cleaned.toLowerCase() === 'null' || cleaned.toLowerCase() === 'na') {
    return null
  }
  return cleaned
}

function parsePrice(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null
  }
  const str = String(value).replace(/[₹,\s]/g, '').trim()
  if (!str || str === '-' || str === '--') return null
  const parsed = Number(str)
  if (!Number.isFinite(parsed) || parsed < 0) return null
  return Math.round(parsed * 100) / 100
}

/**
 * Validates and converts DD/MM/YYYY or YYYY-MM-DD strings into canonical YYYY-MM-DD.
 */
export function parseArrivalDateToISO(rawValue: unknown): { iso: string; raw: string } | null {
  const raw = cleanText(rawValue)
  if (!raw) return null

  let year: number
  let month: number
  let day: number

  const dmy = raw.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/)
  const ymd = raw.match(/^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})$/)

  if (dmy) {
    day = Number(dmy[1])
    month = Number(dmy[2])
    year = Number(dmy[3])
  } else if (ymd) {
    year = Number(ymd[1])
    month = Number(ymd[2])
    day = Number(ymd[3])
  } else {
    return null
  }

  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }

  // Verify calendar validity (e.g. reject Feb 30)
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }

  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const normalizedRaw = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${String(year).padStart(4, '0')}`
  return { iso, raw: normalizedRaw }
}

export function formatISOToDMY(isoDate: string): string | null {
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  return `${match[3]}/${match[2]}/${match[1]}`
}

/**
 * Validates and normalizes a raw data.gov.in AGMARKNET record.
 * Returns null if the record fails validation rules.
 */
export function normalizeAndValidateRecord(
  raw: Record<string, unknown>,
  resourceId: string
): MandiPriceRecord | null {
  if (!raw || typeof raw !== 'object') return null

  const state = cleanText(raw.state ?? raw.State)
  const district = cleanText(raw.district ?? raw.District)
  const market = cleanText(raw.market ?? raw.Market)
  const commodity = cleanText(raw.commodity ?? raw.Commodity)
  const variety = cleanOptionalText(raw.variety ?? raw.Variety)
  const grade = cleanOptionalText(raw.grade ?? raw.Grade)

  // Required identity fields
  if (!state || !market || !commodity) {
    return null
  }

  // Validate arrival date
  const parsedDate = parseArrivalDateToISO(raw.arrival_date ?? raw.Arrival_Date)
  if (!parsedDate) {
    return null
  }

  // Validate numeric prices (₹/quintal)
  const rawMin = raw.min_price ?? raw.Min_Price
  const rawMax = raw.max_price ?? raw.Max_Price
  const rawModal = raw.modal_price ?? raw.Modal_Price

  const minPrice = parsePrice(rawMin)
  const maxPrice = parsePrice(rawMax)
  const modalPrice = parsePrice(rawModal)

  // Reject if raw non-empty price fields failed numeric parsing
  if (rawMin !== undefined && rawMin !== null && cleanText(rawMin) !== '' && minPrice === null) return null
  if (rawMax !== undefined && rawMax !== null && cleanText(rawMax) !== '' && maxPrice === null) return null
  if (rawModal !== undefined && rawModal !== null && cleanText(rawModal) !== '' && modalPrice === null) return null

  // At least one valid positive price must be present
  if (
    (modalPrice === null || modalPrice <= 0) &&
    (minPrice === null || minPrice <= 0) &&
    (maxPrice === null || maxPrice <= 0)
  ) {
    return null
  }

  // Min must not exceed Max
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    return null
  }

  // Modal price must be within [min, max] when all three are present and > 0
  if (
    minPrice !== null &&
    maxPrice !== null &&
    modalPrice !== null &&
    minPrice > 0 &&
    maxPrice > 0 &&
    (modalPrice < minPrice || modalPrice > maxPrice)
  ) {
    return null
  }

  const id = [
    state.toLowerCase(),
    district.toLowerCase(),
    market.toLowerCase(),
    commodity.toLowerCase(),
    (variety || '').toLowerCase(),
    (grade || '').toLowerCase(),
    parsedDate.iso
  ].join('|')

  return {
    id,
    state,
    district: district || 'Not reported',
    market,
    commodity,
    variety,
    grade,
    arrival_date: parsedDate.iso,
    arrival_date_raw: parsedDate.raw,
    min_price: minPrice,
    max_price: maxPrice,
    modal_price: modalPrice,
    unit: '₹/quintal',
    currency: 'INR',
    data_source: 'AGMARKNET / data.gov.in',
    resource_id: resourceId
  }
}

/**
 * Deduplicates normalized records by composite key.
 */
export function deduplicateRecords(records: MandiPriceRecord[]): MandiPriceRecord[] {
  const map = new Map<string, MandiPriceRecord>()
  for (const rec of records) {
    if (!map.has(rec.id)) {
      map.set(rec.id, rec)
    }
  }
  return Array.from(map.values())
}
