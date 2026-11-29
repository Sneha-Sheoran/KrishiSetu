import fs from 'fs'
import path from 'path'
import { DB_DIR } from '@/lib/localAuthDb'
import {
  deduplicateRecords,
  formatISOToDMY,
  normalizeAndValidateRecord
} from './validator'
import type {
  MandiDatasetMetadata,
  MandiFilterParams,
  MandiInsightsResult,
  MandiPriceMovement,
  MandiPriceRecord,
  MandiRankedMarket,
  MandiSortField,
  MandiSortOrder,
  MandiSyncStatus,
  MandiTrendPoint,
  MandiTrendsResult
} from './types'

export const DAILY_RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070'
export const HISTORICAL_RESOURCE_ID = '35985678-0d79-46b4-9ed6-6f13308a1d24'
export const OFFICIAL_SOURCE_NAME = 'AGMARKNET / Open Government Data (data.gov.in)'
export const OFFICIAL_SOURCE_URL = 'https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi'
export const AGMARKNET_PORTAL_URL = 'https://agmarknet.gov.in/'

const DAILY_CACHE_TTL_MS = 30 * 60 * 1000 // 30 minutes
const HISTORICAL_CACHE_TTL_MS = 15 * 60 * 1000 // 15 minutes
const MANUAL_REFRESH_COOLDOWN_MS = 60 * 1000 // 60 seconds rate-limit guard
const UPSTREAM_TIMEOUT_MS = 15_000

const DAILY_CACHE_FILE = path.join(DB_DIR, 'mandi_daily_cache.json')
const HISTORY_CACHE_FILE = path.join(DB_DIR, 'mandi_history_cache.json')

interface CachedDailySnapshot {
  records: MandiPriceRecord[]
  rejectedRecordCount: number
  apiRetrievedAt: string
  cacheUpdatedAt: string
  sourceUpdatedAt: string | null
  latestArrivalDate: string | null
}

interface CachedHistoryEntry {
  records: MandiPriceRecord[]
  apiRetrievedAt: string
  cacheUpdatedAt: string
}

let memoryDailyCache: CachedDailySnapshot | null = null
let inFlightDailySync: Promise<{
  snapshot: CachedDailySnapshot
  syncStatus: MandiSyncStatus
  warning: string | null
}> | null = null
let lastManualRefreshMs = 0

const memoryHistoryCache = new Map<string, CachedHistoryEntry>()
const inFlightHistoryQueries = new Map<string, Promise<MandiPriceRecord[]>>()

function getApiKey(): string | null {
  const key = process.env.DATA_GOV_IN_API_KEY || process.env.AGMARKNET_API_KEY
  if (!key || !key.trim()) return null
  return key.trim()
}

function readJsonFileSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null
    const raw = fs.readFileSync(filePath, 'utf-8')
    return JSON.parse(raw) as T
  } catch (err) {
    console.warn('[Mandi Service] Failed reading cache file:', filePath, err)
    return null
  }
}

function writeJsonFileSafe(filePath: string, data: unknown): void {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, JSON.stringify(data), 'utf-8')
  } catch (err) {
    console.warn('[Mandi Service] Failed writing cache file:', filePath, err)
  }
}

function loadDiskDailyCache(): CachedDailySnapshot | null {
  if (memoryDailyCache && memoryDailyCache.records.length > 0) {
    return memoryDailyCache
  }
  const disk = readJsonFileSafe<CachedDailySnapshot>(DAILY_CACHE_FILE)
  if (disk && Array.isArray(disk.records) && disk.records.length > 0) {
    memoryDailyCache = disk
    return disk
  }
  return null
}

function computeLatestArrivalDate(records: MandiPriceRecord[]): string | null {
  let latest: string | null = null
  for (const r of records) {
    if (!latest || r.arrival_date > latest) {
      latest = r.arrival_date
    }
  }
  return latest
}

async function fetchDataGovResource(
  resourceId: string,
  params: Record<string, string | number>
): Promise<{ records: Record<string, unknown>[]; total: number; updatedDate: string | null }> {
  const apiKey = getApiKey()
  if (!apiKey) {
    throw new Error('DATA_GOV_IN_API_KEY is not configured in server environment.')
  }

  const url = new URL(`https://api.data.gov.in/resource/${resourceId}`)
  url.searchParams.set('api-key', apiKey)
  url.searchParams.set('format', 'json')
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v))
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)

  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store'
    })

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '')
      throw new Error(`data.gov.in HTTP ${res.status}: ${bodyText.slice(0, 200)}`)
    }

    const json = await res.json()
    const records = Array.isArray(json?.records) ? json.records : []
    const total = Number(json?.total ?? records.length) || records.length
    const updatedDate = typeof json?.updated_date === 'string' ? json.updated_date : null
    return { records, total, updatedDate }
  } finally {
    clearTimeout(timer)
  }
}

async function fetchFullDailySnapshotFromUpstream(): Promise<CachedDailySnapshot> {
  const firstPage = await fetchDataGovResource(DAILY_RESOURCE_ID, {
    limit: 10000,
    offset: 0
  })

  const rawRecords = [...firstPage.records]
  const total = firstPage.total

  // Paginate if upstream publishes more than 10,000 daily records
  let offset = rawRecords.length
  while (offset < total && offset < 30000) {
    const nextPage = await fetchDataGovResource(DAILY_RESOURCE_ID, {
      limit: 10000,
      offset
    })
    if (nextPage.records.length === 0) break
    rawRecords.push(...nextPage.records)
    offset += nextPage.records.length
  }

  const validRecords: MandiPriceRecord[] = []
  let rejectedCount = 0

  for (const raw of rawRecords) {
    const normalized = normalizeAndValidateRecord(raw, DAILY_RESOURCE_ID)
    if (normalized) {
      validRecords.push(normalized)
    } else {
      rejectedCount++
    }
  }

  const deduplicated = deduplicateRecords(validRecords)
  const nowIso = new Date().toISOString()

  const snapshot: CachedDailySnapshot = {
    records: deduplicated,
    rejectedRecordCount: rejectedCount,
    apiRetrievedAt: nowIso,
    cacheUpdatedAt: nowIso,
    sourceUpdatedAt: firstPage.updatedDate,
    latestArrivalDate: computeLatestArrivalDate(deduplicated)
  }

  memoryDailyCache = snapshot
  writeJsonFileSafe(DAILY_CACHE_FILE, snapshot)

  return snapshot
}

/**
 * Returns the daily AGMARKNET snapshot with server-side caching, rate-limit protection,
 * and automatic fallback to persisted cache when upstream is unreachable.
 */
export async function getDailyMandiDataset(options?: { forceRefresh?: boolean }): Promise<{
  records: MandiPriceRecord[]
  metadata: MandiDatasetMetadata
}> {
  const existingCache = loadDiskDailyCache()
  const nowMs = Date.now()
  const cacheAgeMs = existingCache
    ? nowMs - new Date(existingCache.cacheUpdatedAt).getTime()
    : Infinity

  const wantsForce = Boolean(options?.forceRefresh)
  const canForce = wantsForce && nowMs - lastManualRefreshMs >= MANUAL_REFRESH_COOLDOWN_MS

  // Serve fresh cache if still within TTL (or if manual refresh was rate-limited)
  if (existingCache && ((cacheAgeMs < DAILY_CACHE_TTL_MS && !wantsForce) || (wantsForce && !canForce))) {
    const rateLimitedNote =
      wantsForce && !canForce
        ? 'Refresh requests are limited to once per minute. Showing recently synchronized government records.'
        : null

    return {
      records: existingCache.records,
      metadata: buildMetadata(existingCache, 'UPDATED', rateLimitedNote)
    }
  }

  if (wantsForce && canForce) {
    lastManualRefreshMs = nowMs
  }

  if (!inFlightDailySync) {
    inFlightDailySync = (async () => {
      try {
        const fresh = await fetchFullDailySnapshotFromUpstream()
        return { snapshot: fresh, syncStatus: 'UPDATED' as MandiSyncStatus, warning: null }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err)
        console.error('[Mandi Service] Upstream AGMARKNET/data.gov.in sync failed:', errMsg)

        const fallback = loadDiskDailyCache()
        if (fallback) {
          return {
            snapshot: fallback,
            syncStatus: 'CACHED' as MandiSyncStatus,
            warning:
              'Latest update from AGMARKNET / data.gov.in could not be retrieved. Showing last successfully synchronized records from cache.'
          }
        }

        return {
          snapshot: {
            records: [],
            rejectedRecordCount: 0,
            apiRetrievedAt: '',
            cacheUpdatedAt: '',
            sourceUpdatedAt: null,
            latestArrivalDate: null
          },
          syncStatus: 'UNAVAILABLE' as MandiSyncStatus,
          warning:
            'AGMARKNET / data.gov.in data source is temporarily unavailable and no cached records are stored yet.'
        }
      } finally {
        inFlightDailySync = null
      }
    })()
  }

  const result = await inFlightDailySync
  return {
    records: result.snapshot.records,
    metadata: buildMetadata(result.snapshot, result.syncStatus, result.warning)
  }
}

function buildMetadata(
  snapshot: CachedDailySnapshot,
  syncStatus: MandiSyncStatus,
  warning: string | null
): MandiDatasetMetadata {
  return {
    sourceName: OFFICIAL_SOURCE_NAME,
    sourceUrl: OFFICIAL_SOURCE_URL,
    agmarknetUrl: AGMARKNET_PORTAL_URL,
    resourceId: DAILY_RESOURCE_ID,
    historicalResourceId: HISTORICAL_RESOURCE_ID,
    syncStatus,
    apiRetrievedAt: snapshot.apiRetrievedAt || null,
    cacheUpdatedAt: snapshot.cacheUpdatedAt || null,
    sourceUpdatedAt: snapshot.sourceUpdatedAt || null,
    latestArrivalDate: snapshot.latestArrivalDate || null,
    warning,
    totalValidRecords: snapshot.records.length,
    rejectedRecordCount: snapshot.rejectedRecordCount,
    updateFrequency: 'Daily updates published by AGMARKNET / Ministry of Agriculture & Farmers Welfare'
  }
}

/**
 * Fetches historical variety-wise records from resource 35985678-0d79-46b4-9ed6-6f13308a1d24
 * using targeted server-side filters (State, District, Commodity, Arrival_Date).
 */
export async function fetchHistoricalRecords(params: {
  state?: string
  district?: string
  commodity?: string
  exactDateISO?: string
  limit?: number
}): Promise<{ records: MandiPriceRecord[]; fromCache: boolean; warning: string | null }> {
  const state = params.state?.trim() || ''
  const district = params.district?.trim() || ''
  const commodity = params.commodity?.trim() || ''
  const exactDateDMY = params.exactDateISO ? formatISOToDMY(params.exactDateISO) : null
  const limit = Math.min(1000, Math.max(50, params.limit ?? 500))

  if (!commodity && !state && !exactDateDMY) {
    return { records: [], fromCache: false, warning: null }
  }

  const cacheKey = JSON.stringify({ state, district, commodity, exactDateDMY, limit })
  const nowMs = Date.now()
  const memCached = memoryHistoryCache.get(cacheKey)
  if (memCached && nowMs - new Date(memCached.cacheUpdatedAt).getTime() < HISTORICAL_CACHE_TTL_MS) {
    return { records: memCached.records, fromCache: false, warning: null }
  }

  const existingInFlight = inFlightHistoryQueries.get(cacheKey)
  if (existingInFlight) {
    const records = await existingInFlight
    return { records, fromCache: false, warning: null }
  }

  const queryPromise = (async () => {
    const apiParams: Record<string, string | number> = {
      limit,
      'sort[Arrival_Date]': 'desc'
    }
    if (state) apiParams['filters[State]'] = state
    if (district) apiParams['filters[District]'] = district
    if (commodity) apiParams['filters[Commodity]'] = commodity
    if (exactDateDMY) apiParams['filters[Arrival_Date]'] = exactDateDMY

    const upstream = await fetchDataGovResource(HISTORICAL_RESOURCE_ID, apiParams)
    const valid: MandiPriceRecord[] = []
    for (const raw of upstream.records) {
      const normalized = normalizeAndValidateRecord(raw, HISTORICAL_RESOURCE_ID)
      if (normalized) valid.push(normalized)
    }

    const deduped = deduplicateRecords(valid)
    const nowIso = new Date().toISOString()
    const entry: CachedHistoryEntry = {
      records: deduped,
      apiRetrievedAt: nowIso,
      cacheUpdatedAt: nowIso
    }
    memoryHistoryCache.set(cacheKey, entry)

    // Persist compactly to disk cache map (cap at 30 query keys)
    const diskMap = readJsonFileSafe<Record<string, CachedHistoryEntry>>(HISTORY_CACHE_FILE) || {}
    diskMap[cacheKey] = entry
    const keys = Object.keys(diskMap)
    if (keys.length > 30) {
      keys.sort(
        (a, b) =>
          new Date(diskMap[a].cacheUpdatedAt).getTime() - new Date(diskMap[b].cacheUpdatedAt).getTime()
      )
      for (const oldKey of keys.slice(0, keys.length - 30)) {
        delete diskMap[oldKey]
      }
    }
    writeJsonFileSafe(HISTORY_CACHE_FILE, diskMap)

    return deduped
  })()

  inFlightHistoryQueries.set(cacheKey, queryPromise)

  try {
    const records = await queryPromise
    return { records, fromCache: false, warning: null }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[Mandi Service] Historical AGMARKNET query failed:', msg)

    const diskMap = readJsonFileSafe<Record<string, CachedHistoryEntry>>(HISTORY_CACHE_FILE)
    const fallback = diskMap?.[cacheKey]
    if (fallback && Array.isArray(fallback.records)) {
      return {
        records: fallback.records,
        fromCache: true,
        warning: 'Historical source could not be reached; showing cached historical records.'
      }
    }
    return {
      records: [],
      fromCache: false,
      warning: 'Historical records could not be retrieved from AGMARKNET / data.gov.in.'
    }
  } finally {
    inFlightHistoryQueries.delete(cacheKey)
  }
}

export function filterMandiRecords(
  records: MandiPriceRecord[],
  params: MandiFilterParams
): MandiPriceRecord[] {
  const state = params.state?.trim().toLowerCase()
  const district = params.district?.trim().toLowerCase()
  const commodity = params.commodity?.trim().toLowerCase()
  const variety = params.variety?.trim().toLowerCase()
  const market = params.market?.trim().toLowerCase()
  const dateFrom = params.dateFrom?.trim()
  const dateTo = params.dateTo?.trim()
  const search = params.search?.trim().toLowerCase()

  return records.filter((r) => {
    if (state && r.state.toLowerCase() !== state) return false
    if (district && r.district.toLowerCase() !== district) return false
    if (commodity && r.commodity.toLowerCase() !== commodity) return false
    if (variety && variety !== 'all') {
      const rVar = (r.variety || 'Not reported').toLowerCase()
      if (rVar !== variety) return false
    }
    if (market && r.market.toLowerCase() !== market) return false
    if (dateFrom && r.arrival_date < dateFrom) return false
    if (dateTo && r.arrival_date > dateTo) return false
    if (search) {
      const haystack = `${r.commodity} ${r.market} ${r.district} ${r.state} ${r.variety || ''}`.toLowerCase()
      if (!haystack.includes(search)) return false
    }
    return true
  })
}

export function sortMandiRecords(
  records: MandiPriceRecord[],
  sortBy: MandiSortField = 'modal_price',
  sortOrder: MandiSortOrder = 'desc'
): MandiPriceRecord[] {
  const dir = sortOrder === 'asc' ? 1 : -1
  return [...records].sort((a, b) => {
    if (sortBy === 'modal_price') {
      const pA = a.modal_price ?? -1
      const pB = b.modal_price ?? -1
      if (pA !== pB) return (pA - pB) * dir
      return a.market.localeCompare(b.market)
    }
    if (sortBy === 'market') {
      const cmp = a.market.localeCompare(b.market)
      if (cmp !== 0) return cmp * dir
      return (b.modal_price ?? 0) - (a.modal_price ?? 0)
    }
    if (sortBy === 'commodity') {
      const cmp = a.commodity.localeCompare(b.commodity)
      if (cmp !== 0) return cmp * dir
      return a.market.localeCompare(b.market)
    }
    // arrival_date
    if (a.arrival_date !== b.arrival_date) {
      return a.arrival_date.localeCompare(b.arrival_date) * dir
    }
    return (b.modal_price ?? 0) - (a.modal_price ?? 0)
  })
}

export function getAvailableStates(records: MandiPriceRecord[]): string[] {
  return Array.from(new Set(records.map((r) => r.state).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  )
}

export function getAvailableDistricts(records: MandiPriceRecord[], state?: string): string[] {
  const st = state?.trim().toLowerCase()
  const filtered = st ? records.filter((r) => r.state.toLowerCase() === st) : records
  return Array.from(
    new Set(filtered.map((r) => r.district).filter((d) => d && d !== 'Not reported'))
  ).sort((a, b) => a.localeCompare(b))
}

export function getAvailableCommodities(
  records: MandiPriceRecord[],
  filters?: { state?: string; district?: string; market?: string }
): string[] {
  const st = filters?.state?.trim().toLowerCase()
  const dist = filters?.district?.trim().toLowerCase()
  const mkt = filters?.market?.trim().toLowerCase()

  const filtered = records.filter((r) => {
    if (st && r.state.toLowerCase() !== st) return false
    if (dist && r.district.toLowerCase() !== dist) return false
    if (mkt && r.market.toLowerCase() !== mkt) return false
    return true
  })

  return Array.from(new Set(filtered.map((r) => r.commodity).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  )
}

export function getAvailableVarieties(
  records: MandiPriceRecord[],
  filters?: { state?: string; district?: string; commodity?: string; market?: string }
): string[] {
  const st = filters?.state?.trim().toLowerCase()
  const dist = filters?.district?.trim().toLowerCase()
  const comm = filters?.commodity?.trim().toLowerCase()
  const mkt = filters?.market?.trim().toLowerCase()

  const filtered = records.filter((r) => {
    if (st && r.state.toLowerCase() !== st) return false
    if (dist && r.district.toLowerCase() !== dist) return false
    if (comm && r.commodity.toLowerCase() !== comm) return false
    if (mkt && r.market.toLowerCase() !== mkt) return false
    return true
  })

  return Array.from(new Set(filtered.map((r) => r.variety).filter((v): v is string => Boolean(v)))).sort(
    (a, b) => a.localeCompare(b)
  )
}

export function getAvailableMarkets(
  records: MandiPriceRecord[],
  filters?: { state?: string; district?: string; commodity?: string }
): Array<{ market: string; district: string; state: string }> {
  const st = filters?.state?.trim().toLowerCase()
  const dist = filters?.district?.trim().toLowerCase()
  const comm = filters?.commodity?.trim().toLowerCase()

  const map = new Map<string, { market: string; district: string; state: string }>()
  for (const r of records) {
    if (st && r.state.toLowerCase() !== st) continue
    if (dist && r.district.toLowerCase() !== dist) continue
    if (comm && r.commodity.toLowerCase() !== comm) continue
    const key = r.market.toLowerCase()
    if (!map.has(key)) {
      map.set(key, { market: r.market, district: r.district, state: r.state })
    }
  }

  return Array.from(map.values()).sort((a, b) => a.market.localeCompare(b.market))
}

/**
 * Fetches combined records (daily snapshot + historical resource when date filters require it).
 */
export async function getFilteredMandiPrices(
  params: MandiFilterParams & { forceRefresh?: boolean }
): Promise<{
  records: MandiPriceRecord[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  metadata: MandiDatasetMetadata
  allFilteredRecords: MandiPriceRecord[]
}> {
  const { records: dailyRecords, metadata } = await getDailyMandiDataset({
    forceRefresh: params.forceRefresh
  })

  let combinedPool = dailyRecords
  let extraWarning: string | null = null

  // If user requests dates not in today's daily snapshot, also query the historical resource
  const latestDaily = metadata.latestArrivalDate
  const needsHistoricalLookup = Boolean(
    (params.dateFrom && (!latestDaily || params.dateFrom < latestDaily)) ||
      (params.dateTo && (!latestDaily || params.dateTo < latestDaily))
  )

  if (needsHistoricalLookup) {
    const exactSingleDate =
      params.dateFrom && params.dateTo && params.dateFrom === params.dateTo
        ? params.dateFrom
        : undefined
    const hist = await fetchHistoricalRecords({
      state: params.state,
      district: params.district,
      commodity: params.commodity,
      exactDateISO: exactSingleDate,
      limit: 600
    })
    if (hist.records.length > 0) {
      combinedPool = deduplicateRecords([...dailyRecords, ...hist.records])
    }
    if (hist.warning) {
      extraWarning = hist.warning
    }
  }

  const filtered = filterMandiRecords(combinedPool, params)
  const sorted = sortMandiRecords(
    filtered,
    params.sortBy || 'modal_price',
    params.sortOrder || 'desc'
  )

  const pageSize = Math.min(50, Math.max(1, Number(params.pageSize) || 12))
  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const page = Math.min(totalPages, Math.max(1, Number(params.page) || 1))
  const start = (page - 1) * pageSize
  const paginated = sorted.slice(start, start + pageSize)

  const finalMetadata: MandiDatasetMetadata = {
    ...metadata,
    warning: metadata.warning || extraWarning
  }

  return {
    records: paginated,
    total,
    page,
    pageSize,
    totalPages,
    metadata: finalMetadata,
    allFilteredRecords: sorted
  }
}

function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-')
  if (parts.length !== 3) return isoDate
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const mIdx = Number(parts[1]) - 1
  return `${Number(parts[2])} ${months[mIdx] || parts[1]}`
}

/**
 * Builds authentic historical trend points from daily + historical AGMARKNET datasets.
 * Never fabricates missing dates.
 */
export async function getMandiTrends(params: {
  commodity?: string
  state?: string
  district?: string
  market?: string
  variety?: string
  periodDays?: number
}): Promise<{ trends: MandiTrendsResult; metadata: MandiDatasetMetadata }> {
  const rawPeriod = Number(params.periodDays) || 7
  const periodDays: 7 | 15 | 30 | 90 =
    rawPeriod === 90 ? 90 : rawPeriod === 30 ? 30 : rawPeriod === 15 ? 15 : 7

  const commodity = params.commodity?.trim() || null
  const state = params.state?.trim() || undefined
  const district = params.district?.trim() || undefined
  const market = params.market?.trim() || null
  const variety = params.variety?.trim() && params.variety.trim().toLowerCase() !== 'all' ? params.variety.trim() : null

  const { records: dailyRecords, metadata } = await getDailyMandiDataset()

  if (!commodity) {
    return {
      trends: {
        commodity: null,
        market,
        variety,
        periodDays,
        points: [],
        availableDays: 0,
        dateRange: { from: null, to: null },
        explanation: 'Select a specific commodity to view its verified multi-day modal price trend.'
      },
      metadata
    }
  }

  const hist = await fetchHistoricalRecords({
    state,
    district,
    commodity,
    limit: periodDays >= 30 ? 800 : 500
  })

  const merged = deduplicateRecords([...dailyRecords, ...hist.records])
  const matched = filterMandiRecords(merged, {
    state,
    district,
    commodity,
    variety: variety || undefined,
    market: market || undefined
  }).filter((r) => r.modal_price !== null && r.modal_price > 0)

  if (matched.length === 0) {
    return {
      trends: {
        commodity,
        market,
        variety,
        periodDays,
        points: [],
        availableDays: 0,
        dateRange: { from: null, to: null },
        explanation: `No historical AGMARKNET records found for ${commodity}${market ? ` in ${market}` : ''}.`
      },
      metadata: {
        ...metadata,
        warning: metadata.warning || hist.warning
      }
    }
  }

  // Anchor cutoff date on the latest real arrival date available in dataset
  const latestDate = computeLatestArrivalDate(matched) || new Date().toISOString().split('T')[0]
  const cutoffMs = new Date(`${latestDate}T00:00:00Z`).getTime() - (periodDays - 1) * 86_400_000
  const cutoffISO = new Date(cutoffMs).toISOString().split('T')[0]

  const inWindow = matched.filter((r) => r.arrival_date >= cutoffISO && r.arrival_date <= latestDate)

  // Group strictly by reported arrival_date (never invent missing dates)
  const byDate = new Map<string, MandiPriceRecord[]>()
  for (const r of inWindow) {
    const arr = byDate.get(r.arrival_date) || []
    arr.push(r)
    byDate.set(r.arrival_date, arr)
  }

  const sortedDates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b))
  const points: MandiTrendPoint[] = sortedDates.map((isoDate) => {
    const group = byDate.get(isoDate) || []
    const modalPrices = group.map((g) => g.modal_price!).filter((p) => p > 0)
    const minPrices = group.map((g) => g.min_price).filter((p): p is number => p !== null && p > 0)
    const maxPrices = group.map((g) => g.max_price).filter((p): p is number => p !== null && p > 0)

    const avgModal = Math.round(modalPrices.reduce((s, p) => s + p, 0) / modalPrices.length)
    const minPrice = minPrices.length > 0 ? Math.min(...minPrices) : null
    const maxPrice = maxPrices.length > 0 ? Math.max(...maxPrices) : null

    const uniqueMarkets = Array.from(new Set(group.map((g) => g.market)))
    const marketLabel =
      uniqueMarkets.length === 1 ? uniqueMarkets[0] : `${uniqueMarkets.length} markets avg`

    return {
      date: isoDate,
      displayDate: formatDisplayDate(isoDate),
      arrivalDateRaw: group[0].arrival_date_raw,
      modalPrice: avgModal,
      minPrice,
      maxPrice,
      market: marketLabel,
      variety: variety || (group.length === 1 ? group[0].variety : null),
      observationCount: group.length
    }
  })

  const explanation =
    points.length < periodDays
      ? `Showing ${points.length} available reporting ${points.length === 1 ? 'day' : 'days'} out of the selected ${periodDays}-day window. Missing dates are omitted because mandis report only on active arrival days.`
      : null

  return {
    trends: {
      commodity,
      market,
      variety,
      periodDays,
      points,
      availableDays: points.length,
      dateRange: {
        from: points[0]?.date || null,
        to: points[points.length - 1]?.date || null
      },
      explanation
    },
    metadata: {
      ...metadata,
      warning: metadata.warning || hist.warning
    }
  }
}

/**
 * Computes Market Insights (Highest, Lowest, Average, Comparable Price Movement, Ranked Markets)
 * purely from validated AGMARKNET records.
 */
export async function getMandiInsights(params: MandiFilterParams): Promise<{
  insights: MandiInsightsResult
  metadata: MandiDatasetMetadata
}> {
  const commodity = params.commodity?.trim() || null
  const variety =
    params.variety?.trim() && params.variety.trim().toLowerCase() !== 'all'
      ? params.variety.trim()
      : null

  const comparisonDisclaimer =
    'A higher modal price alone does not guarantee the best selling option — transport distance, lot quantity, produce quality/grade, mandi fees, and local buyer demand also determine net returns.'

  const { records: dailyRecords, metadata } = await getDailyMandiDataset()

  if (!commodity) {
    return {
      insights: {
        commodity: null,
        variety: null,
        observationCount: 0,
        dateRange: { from: null, to: null },
        highestModal: null,
        lowestModal: null,
        averageModal: null,
        priceMovement: null,
        priceMovementNote: 'Select a specific commodity to calculate comparable price movement.',
        rankedMarkets: [],
        comparisonDisclaimer,
        insufficientReason:
          'Select a specific commodity in the filters above to view Market Insights without mixing unrelated crops.'
      },
      metadata
    }
  }

  // Pull historical records too so Price Movement can compare same market + same variety across dates
  const hist = await fetchHistoricalRecords({
    state: params.state,
    district: params.district,
    commodity,
    limit: 500
  })

  const combinedPool = deduplicateRecords([...dailyRecords, ...hist.records])

  // Current filtered slice for Highest/Lowest/Average/Ranked
  const currentScope = filterMandiRecords(
    params.dateFrom || params.dateTo ? combinedPool : dailyRecords,
    params
  ).filter((r) => r.modal_price !== null && r.modal_price > 0)

  // If dateFrom/dateTo yielded nothing in dailyRecords, check combinedPool
  const validObservations =
    currentScope.length > 0
      ? currentScope
      : filterMandiRecords(combinedPool, params).filter((r) => r.modal_price !== null && r.modal_price > 0)

  if (validObservations.length === 0) {
    return {
      insights: {
        commodity,
        variety,
        observationCount: 0,
        dateRange: { from: null, to: null },
        highestModal: null,
        lowestModal: null,
        averageModal: null,
        priceMovement: null,
        priceMovementNote: 'Insufficient data for comparison.',
        rankedMarkets: [],
        comparisonDisclaimer,
        insufficientReason: 'Insufficient data for comparison.'
      },
      metadata: {
        ...metadata,
        warning: metadata.warning || hist.warning
      }
    }
  }

  let highest = validObservations[0]
  let lowest = validObservations[0]
  let sumModal = 0
  let minDate = validObservations[0].arrival_date
  let maxDate = validObservations[0].arrival_date

  for (const r of validObservations) {
    const price = r.modal_price!
    sumModal += price
    if (price > highest.modal_price!) highest = r
    if (price < lowest.modal_price!) lowest = r
    if (r.arrival_date < minDate) minDate = r.arrival_date
    if (r.arrival_date > maxDate) maxDate = r.arrival_date
  }

  const avgModalValue = Math.round(sumModal / validObservations.length)

  // Comparable Price Movement: strictly same market + same commodity + same variety across distinct dates
  const comparablePool = filterMandiRecords(combinedPool, {
    state: params.state,
    district: params.district,
    commodity,
    variety: variety || undefined,
    market: params.market
  }).filter((r) => r.modal_price !== null && r.modal_price > 0)

  const byComparableSeries = new Map<string, MandiPriceRecord[]>()
  for (const r of comparablePool) {
    const key = `${r.state.toLowerCase()}|${r.district.toLowerCase()}|${r.market.toLowerCase()}|${(r.variety || 'Not reported').toLowerCase()}`
    const arr = byComparableSeries.get(key) || []
    arr.push(r)
    byComparableSeries.set(key, arr)
  }

  let priceMovement: MandiPriceMovement | null = null
  let priceMovementNote: string | null = null

  // Pick the comparable series with the most recent observation and >= 2 distinct dates
  const candidateMovements: MandiPriceMovement[] = []
  for (const series of byComparableSeries.values()) {
    const sortedSeries = [...series].sort((a, b) => b.arrival_date.localeCompare(a.arrival_date))
    const latestObs = sortedSeries[0]
    const prevObs = sortedSeries.find((r) => r.arrival_date < latestObs.arrival_date)
    if (latestObs && prevObs && latestObs.modal_price !== null && prevObs.modal_price !== null && prevObs.modal_price > 0) {
      const diff = Math.round((latestObs.modal_price - prevObs.modal_price) * 100) / 100
      const percentChange = Math.round(((diff / prevObs.modal_price) * 100) * 10) / 10
      candidateMovements.push({
        market: latestObs.market,
        district: latestObs.district,
        state: latestObs.state,
        commodity: latestObs.commodity,
        variety: latestObs.variety,
        latestPrice: latestObs.modal_price,
        previousPrice: prevObs.modal_price,
        diff,
        percentChange,
        latestDate: latestObs.arrival_date,
        previousDate: prevObs.arrival_date
      })
    }
  }

  if (candidateMovements.length > 0) {
    candidateMovements.sort((a, b) => b.latestDate.localeCompare(a.latestDate))
    priceMovement = candidateMovements[0]
  } else {
    priceMovementNote =
      'No prior comparable observation found for the same market and variety to compute price movement.'
  }

  // Best Available Market Comparison: latest record per market+variety in validObservations
  const latestPerMarket = new Map<string, MandiPriceRecord>()
  for (const r of validObservations) {
    const key = `${r.market.toLowerCase()}|${r.district.toLowerCase()}|${r.state.toLowerCase()}|${(r.variety || '').toLowerCase()}`
    const existing = latestPerMarket.get(key)
    if (!existing || r.arrival_date > existing.arrival_date || (r.arrival_date === existing.arrival_date && r.modal_price! > existing.modal_price!)) {
      latestPerMarket.set(key, r)
    }
  }

  const rankedMarkets: MandiRankedMarket[] = Array.from(latestPerMarket.values())
    .sort((a, b) => b.modal_price! - a.modal_price!)
    .slice(0, 10)
    .map((r, idx) => ({
      rank: idx + 1,
      market: r.market,
      district: r.district,
      state: r.state,
      variety: r.variety,
      min_price: r.min_price,
      max_price: r.max_price,
      modal_price: r.modal_price!,
      arrival_date: r.arrival_date,
      data_source: r.data_source
    }))

  return {
    insights: {
      commodity,
      variety,
      observationCount: validObservations.length,
      dateRange: { from: minDate, to: maxDate },
      highestModal: {
        market: highest.market,
        district: highest.district,
        state: highest.state,
        variety: highest.variety,
        modal_price: highest.modal_price!,
        arrival_date: highest.arrival_date
      },
      lowestModal: {
        market: lowest.market,
        district: lowest.district,
        state: lowest.state,
        variety: lowest.variety,
        modal_price: lowest.modal_price!,
        arrival_date: lowest.arrival_date
      },
      averageModal: {
        value: avgModalValue,
        observationCount: validObservations.length,
        calculationNote: `Arithmetic mean of ${validObservations.length} valid modal price observations${minDate === maxDate ? ` on ${minDate}` : ` from ${minDate} to ${maxDate}`}.`
      },
      priceMovement,
      priceMovementNote,
      rankedMarkets,
      comparisonDisclaimer,
      insufficientReason:
        rankedMarkets.length < 2 ? 'Insufficient data for comparison across multiple markets.' : null
    },
    metadata: {
      ...metadata,
      warning: metadata.warning || hist.warning
    }
  }
}
