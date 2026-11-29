'use client'

import { useState, useEffect, useCallback } from 'react'
import { AlertCircle } from 'lucide-react'
import MarketHeaderAndFilters, { type MarketFilterDraft } from '@/components/market/MarketHeaderAndFilters'
import MarketPriceTable from '@/components/market/MarketPriceTable'
import PriceTrendCard from '@/components/market/PriceTrendCard'
import MarketInsightsSection from '@/components/market/MarketInsightsSection'
import CompareMandiSection from '@/components/market/CompareMandiSection'
import AboutDataSection from '@/components/market/AboutDataSection'
import type {
  MandiDatasetMetadata,
  MandiInsightsResult,
  MandiPriceRecord,
  MandiSortField,
  MandiSortOrder,
  MandiTrendsResult
} from '@/lib/mandi/types'

const INITIAL_FILTERS: MarketFilterDraft = {
  state: '',
  district: '',
  commodity: 'Tomato',
  variety: '',
  market: '',
  dateFrom: '',
  dateTo: '',
  search: ''
}

const EMPTY_FILTERS: MarketFilterDraft = {
  state: '',
  district: '',
  commodity: '',
  variety: '',
  market: '',
  dateFrom: '',
  dateTo: '',
  search: ''
}

function buildQueryParams(
  filters: MarketFilterDraft,
  extra?: Record<string, string | number | boolean | undefined>
): string {
  const sp = new URLSearchParams()
  if (filters.state) sp.set('state', filters.state)
  if (filters.district) sp.set('district', filters.district)
  if (filters.commodity) sp.set('commodity', filters.commodity)
  if (filters.variety) sp.set('variety', filters.variety)
  if (filters.market) sp.set('market', filters.market)
  if (filters.dateFrom) sp.set('dateFrom', filters.dateFrom)
  if (filters.dateTo) sp.set('dateTo', filters.dateTo)
  if (filters.search) sp.set('search', filters.search)

  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== '') {
        sp.set(k, String(v))
      }
    }
  }
  return sp.toString()
}

export default function MarketPage() {
  const [draft, setDraft] = useState<MarketFilterDraft>(INITIAL_FILTERS)
  const [applied, setApplied] = useState<MarketFilterDraft>(INITIAL_FILTERS)

  const [sortBy, setSortBy] = useState<MandiSortField>('modal_price')
  const [sortOrder, setSortOrder] = useState<MandiSortOrder>('desc')
  const [page, setPage] = useState<number>(1)
  const pageSize = 12
  const [trendPeriod, setTrendPeriod] = useState<7 | 15 | 30 | 90>(7)

  // Dynamic Filter Options
  const [states, setStates] = useState<string[]>([])
  const [districts, setDistricts] = useState<string[]>([])
  const [commodities, setCommodities] = useState<string[]>([])
  const [varieties, setVarieties] = useState<string[]>([])
  const [markets, setMarkets] = useState<Array<{ market: string; district: string; state: string }>>([])

  // Data States
  const [records, setRecords] = useState<MandiPriceRecord[]>([])
  const [total, setTotal] = useState<number>(0)
  const [totalPages, setTotalPages] = useState<number>(1)
  const [metadata, setMetadata] = useState<MandiDatasetMetadata | null>(null)
  const [trends, setTrends] = useState<MandiTrendsResult | null>(null)
  const [insights, setInsights] = useState<MandiInsightsResult | null>(null)

  const [loadingPrices, setLoadingPrices] = useState<boolean>(true)
  const [loadingTrends, setLoadingTrends] = useState<boolean>(true)
  const [loadingInsights, setLoadingInsights] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [fatalError, setFatalError] = useState<string | null>(null)

  // Load cascading filter dropdown options
  const loadFilterOptions = useCallback(async (f: MarketFilterDraft) => {
    try {
      const districtQuery = f.state ? `?state=${encodeURIComponent(f.state)}` : ''
      const commQuery = buildQueryParams({
        ...EMPTY_FILTERS,
        state: f.state,
        district: f.district,
        market: f.market
      })
      const varQuery = buildQueryParams({
        ...EMPTY_FILTERS,
        state: f.state,
        district: f.district,
        commodity: f.commodity,
        market: f.market
      })
      const mktQuery = buildQueryParams({
        ...EMPTY_FILTERS,
        state: f.state,
        district: f.district,
        commodity: f.commodity
      })

      const [stRes, distRes, commRes, varRes, mktRes] = await Promise.all([
        fetch('/api/mandi/states'),
        fetch(`/api/mandi/districts${districtQuery}`),
        fetch(`/api/mandi/commodities${commQuery ? `?${commQuery}` : ''}`),
        fetch(`/api/mandi/varieties${varQuery ? `?${varQuery}` : ''}`),
        fetch(`/api/mandi/markets${mktQuery ? `?${mktQuery}` : ''}`)
      ])

      const [stJson, distJson, commJson, varJson, mktJson] = await Promise.all([
        stRes.json(),
        distRes.json(),
        commRes.json(),
        varRes.json(),
        mktRes.json()
      ])

      if (Array.isArray(stJson?.states)) setStates(stJson.states)
      if (Array.isArray(distJson?.districts)) setDistricts(distJson.districts)
      if (Array.isArray(commJson?.commodities)) setCommodities(commJson.commodities)
      if (Array.isArray(varJson?.varieties)) setVarieties(varJson.varieties)
      if (Array.isArray(mktJson?.markets)) setMarkets(mktJson.markets)
    } catch (err) {
      console.error('Failed to load filter options:', err)
    }
  }, [])

  // Fetch main price table + metadata
  const loadPrices = useCallback(
    async (
      f: MarketFilterDraft,
      opts: { page: number; sortBy: MandiSortField; sortOrder: MandiSortOrder; refresh?: boolean; skipLoading?: boolean }
    ) => {
      if (!opts.skipLoading) {
        setLoadingPrices(true)
        setFatalError(null)
      }
      try {
        const qs = buildQueryParams(f, {
          sortBy: opts.sortBy,
          sortOrder: opts.sortOrder,
          page: opts.page,
          pageSize,
          refresh: opts.refresh ? 'true' : undefined
        })
        const res = await fetch(`/api/mandi/prices?${qs}`)
        const json = await res.json()

        if (!res.ok) {
          throw new Error(json?.error || 'Failed to retrieve mandi prices.')
        }

        setRecords(Array.isArray(json.records) ? json.records : [])
        setTotal(Number(json.total ?? 0))
        setTotalPages(Number(json.totalPages ?? 1))
        if (json.metadata) setMetadata(json.metadata)

        if (json.metadata?.syncStatus === 'UNAVAILABLE' && (!json.records || json.records.length === 0)) {
          setFatalError(json.metadata.warning || 'Government mandi data source is temporarily unavailable.')
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Market data temporarily unavailable.'
        setFatalError(msg)
      } finally {
        setLoadingPrices(false)
      }
    },
    []
  )

  // Fetch historical trend series
  const loadTrends = useCallback(async (f: MarketFilterDraft, periodDays: 7 | 15 | 30 | 90, skipLoading?: boolean) => {
    if (!skipLoading) setLoadingTrends(true)
    try {
      const qs = buildQueryParams(f, { period: periodDays })
      const res = await fetch(`/api/mandi/trends?${qs}`)
      const json = await res.json()
      if (json?.trends) {
        setTrends(json.trends)
      }
    } catch (err) {
      console.error('Failed to load trends:', err)
    } finally {
      setLoadingTrends(false)
    }
  }, [])

  // Fetch Market Insights
  const loadInsights = useCallback(async (f: MarketFilterDraft, skipLoading?: boolean) => {
    if (!skipLoading) setLoadingInsights(true)
    try {
      const qs = buildQueryParams(f)
      const res = await fetch(`/api/mandi/insights?${qs}`)
      const json = await res.json()
      if (json?.insights) {
        setInsights(json.insights)
      }
    } catch (err) {
      console.error('Failed to load insights:', err)
    } finally {
      setLoadingInsights(false)
    }
  }, [])

  // Initial load
  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      void loadFilterOptions(INITIAL_FILTERS)
      void loadPrices(INITIAL_FILTERS, { page: 1, sortBy: 'modal_price', sortOrder: 'desc', skipLoading: true })
      void loadTrends(INITIAL_FILTERS, 7, true)
      void loadInsights(INITIAL_FILTERS, true)
    })
    return () => {
      active = false
    }
  }, [loadFilterOptions, loadPrices, loadTrends, loadInsights])

  const applyAndFetch = (nextFilters: MarketFilterDraft) => {
    setApplied(nextFilters)
    setPage(1)
    loadFilterOptions(nextFilters)
    loadPrices(nextFilters, { page: 1, sortBy, sortOrder })
    loadTrends(nextFilters, trendPeriod)
    loadInsights(nextFilters)
  }

  const handleDraftChange = (patch: Partial<MarketFilterDraft>) => {
    const nextDraft = { ...draft, ...patch }
    setDraft(nextDraft)

    // Immediately update dropdown options & results when select/date filters change
    const isOnlySearchTyping =
      Object.keys(patch).length === 1 && Object.prototype.hasOwnProperty.call(patch, 'search')
    if (!isOnlySearchTyping) {
      applyAndFetch(nextDraft)
    }
  }

  const handleApply = () => {
    applyAndFetch(draft)
  }

  const handleReset = () => {
    setDraft(EMPTY_FILTERS)
    applyAndFetch(EMPTY_FILTERS)
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([
      loadPrices(applied, { page, sortBy, sortOrder, refresh: true }),
      loadFilterOptions(applied),
      loadTrends(applied, trendPeriod),
      loadInsights(applied)
    ])
    setRefreshing(false)
  }

  const handleSortChange = (field: MandiSortField) => {
    const nextOrder: MandiSortOrder =
      sortBy === field ? (sortOrder === 'asc' ? 'desc' : 'asc') : field === 'modal_price' || field === 'arrival_date' ? 'desc' : 'asc'
    setSortBy(field)
    setSortOrder(nextOrder)
    setPage(1)
    loadPrices(applied, { page: 1, sortBy: field, sortOrder: nextOrder })
  }

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage)
    loadPrices(applied, { page: nextPage, sortBy, sortOrder })
  }

  const handlePeriodChange = (days: 7 | 15 | 30 | 90) => {
    setTrendPeriod(days)
    loadTrends(applied, days)
  }

  // Merge current table records + ranked insight markets so CompareMandiSection has full eligible list
  const comparisonPool: MandiPriceRecord[] = [
    ...records,
    ...(insights?.rankedMarkets || []).map((rm) => ({
      id: `${rm.state.toLowerCase()}|${rm.district.toLowerCase()}|${rm.market.toLowerCase()}|${(insights?.commodity || '').toLowerCase()}|${(rm.variety || '').toLowerCase()}||${rm.arrival_date}`,
      state: rm.state,
      district: rm.district,
      market: rm.market,
      commodity: insights?.commodity || applied.commodity,
      variety: rm.variety,
      grade: null,
      arrival_date: rm.arrival_date,
      arrival_date_raw: rm.arrival_date,
      min_price: rm.min_price,
      max_price: rm.max_price,
      modal_price: rm.modal_price,
      unit: '₹/quintal' as const,
      currency: 'INR' as const,
      data_source: rm.data_source,
      resource_id: metadata?.resourceId || ''
    }))
  ]

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      <MarketHeaderAndFilters
        metadata={metadata}
        totalMatching={total}
        loading={loadingPrices}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        draft={draft}
        onDraftChange={handleDraftChange}
        onApply={handleApply}
        onReset={handleReset}
        states={states}
        districts={districts}
        commodities={commodities}
        varieties={varieties}
        markets={markets}
      />

      {fatalError && records.length === 0 ? (
        <div className="bg-red-50 text-red-700 p-6 rounded-2xl border border-red-200 flex flex-col items-center justify-center text-center gap-3">
          <AlertCircle className="w-10 h-10 text-red-500" />
          <h3 className="text-xl font-bold">Market Data Unavailable</h3>
          <p className="text-sm max-w-md">{fatalError}</p>
        </div>
      ) : (
        <>
          {/* Main Grid: Table on left (2 cols) + Price Trend on right (1 col) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2">
              <MarketPriceTable
                records={records}
                total={total}
                page={page}
                pageSize={pageSize}
                totalPages={totalPages}
                sortBy={sortBy}
                sortOrder={sortOrder}
                loading={loadingPrices}
                onSortChange={handleSortChange}
                onPageChange={handlePageChange}
                onResetFilters={handleReset}
              />
            </div>

            <div className="lg:col-span-1">
              <PriceTrendCard
                trends={trends}
                periodDays={trendPeriod}
                loading={loadingTrends}
                onPeriodChange={handlePeriodChange}
              />
            </div>
          </div>

          {/* Market Insights */}
          <MarketInsightsSection insights={insights} loading={loadingInsights} />

          {/* Compare Mandi Prices */}
          <CompareMandiSection
            commodity={applied.commodity}
            variety={applied.variety}
            records={comparisonPool}
          />

          {/* About This Data */}
          <AboutDataSection metadata={metadata} />
        </>
      )}
    </div>
  )
}
