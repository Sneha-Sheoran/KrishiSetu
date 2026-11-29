export type MandiSyncStatus = 'UPDATED' | 'CACHED' | 'UNAVAILABLE'

export interface MandiPriceRecord {
  id: string
  state: string
  district: string
  market: string
  commodity: string
  variety: string | null
  grade: string | null
  arrival_date: string // ISO YYYY-MM-DD
  arrival_date_raw: string // DD/MM/YYYY
  min_price: number | null
  max_price: number | null
  modal_price: number | null
  unit: '₹/quintal'
  currency: 'INR'
  data_source: string
  resource_id: string
}

export interface MandiDatasetMetadata {
  sourceName: string
  sourceUrl: string
  agmarknetUrl: string
  resourceId: string
  historicalResourceId: string
  syncStatus: MandiSyncStatus
  apiRetrievedAt: string | null
  cacheUpdatedAt: string | null
  sourceUpdatedAt: string | null
  latestArrivalDate: string | null
  warning: string | null
  totalValidRecords: number
  rejectedRecordCount: number
  updateFrequency: string
}

export type MandiSortField = 'modal_price' | 'market' | 'arrival_date' | 'commodity'
export type MandiSortOrder = 'asc' | 'desc'

export interface MandiFilterParams {
  state?: string
  district?: string
  commodity?: string
  variety?: string
  market?: string
  dateFrom?: string
  dateTo?: string
  search?: string
  sortBy?: MandiSortField
  sortOrder?: MandiSortOrder
  page?: number
  pageSize?: number
}

export interface MandiTrendPoint {
  date: string // YYYY-MM-DD
  displayDate: string // e.g. "29 Nov"
  arrivalDateRaw: string
  modalPrice: number
  minPrice: number | null
  maxPrice: number | null
  market: string
  variety: string | null
  observationCount: number
}

export interface MandiTrendsResult {
  commodity: string | null
  market: string | null
  variety: string | null
  periodDays: 7 | 15 | 30 | 90
  points: MandiTrendPoint[]
  availableDays: number
  dateRange: { from: string | null; to: string | null }
  explanation: string | null
}

export interface MandiRankedMarket {
  rank: number
  market: string
  district: string
  state: string
  variety: string | null
  min_price: number | null
  max_price: number | null
  modal_price: number
  arrival_date: string
  data_source: string
}

export interface MandiPriceMovement {
  market: string
  district: string
  state: string
  commodity: string
  variety: string | null
  latestPrice: number
  previousPrice: number
  diff: number
  percentChange: number
  latestDate: string
  previousDate: string
}

export interface MandiInsightsResult {
  commodity: string | null
  variety: string | null
  observationCount: number
  dateRange: { from: string | null; to: string | null }
  highestModal: {
    market: string
    district: string
    state: string
    variety: string | null
    modal_price: number
    arrival_date: string
  } | null
  lowestModal: {
    market: string
    district: string
    state: string
    variety: string | null
    modal_price: number
    arrival_date: string
  } | null
  averageModal: {
    value: number
    observationCount: number
    calculationNote: string
  } | null
  priceMovement: MandiPriceMovement | null
  priceMovementNote: string | null
  rankedMarkets: MandiRankedMarket[]
  comparisonDisclaimer: string
  insufficientReason: string | null
}
