'use client'

import { RefreshCw, Search, RotateCcw, SlidersHorizontal, AlertTriangle } from 'lucide-react'
import type { MandiDatasetMetadata } from '@/lib/mandi/types'

export interface MarketFilterDraft {
  state: string
  district: string
  commodity: string
  variety: string
  market: string
  dateFrom: string
  dateTo: string
  search: string
}

interface MarketHeaderAndFiltersProps {
  metadata: MandiDatasetMetadata | null
  totalMatching: number
  loading: boolean
  refreshing: boolean
  onRefresh: () => void
  draft: MarketFilterDraft
  onDraftChange: (patch: Partial<MarketFilterDraft>) => void
  onApply: () => void
  onReset: () => void
  states: string[]
  districts: string[]
  commodities: string[]
  varieties: string[]
  markets: Array<{ market: string; district: string; state: string }>
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not yet synchronized'
  const dt = new Date(iso)
  if (isNaN(dt.getTime())) return 'Not reported'
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })
}

export default function MarketHeaderAndFilters({
  metadata,
  totalMatching,
  loading,
  refreshing,
  onRefresh,
  draft,
  onDraftChange,
  onApply,
  onReset,
  states,
  districts,
  commodities,
  varieties,
  markets
}: MarketHeaderAndFiltersProps) {
  const syncStatus = metadata?.syncStatus || 'UNAVAILABLE'

  let statusLabel = 'Source temporarily unavailable'
  let dotClass = 'bg-red-500'
  let pillClass = 'border-red-200 bg-red-50 text-red-800'

  if (!loading && metadata) {
    if (syncStatus === 'UNAVAILABLE') {
      statusLabel = 'Source temporarily unavailable'
      dotClass = 'bg-red-500'
      pillClass = 'border-red-200 bg-red-50 text-red-800'
    } else if (syncStatus === 'CACHED') {
      statusLabel = 'Showing cached data'
      dotClass = 'bg-amber-500'
      pillClass = 'border-amber-200 bg-amber-50 text-amber-900'
    } else if (totalMatching === 0) {
      statusLabel = 'No matching market records'
      dotClass = 'bg-amber-500'
      pillClass = 'border-amber-200 bg-amber-50 text-amber-900'
    } else {
      statusLabel = 'Successfully updated'
      dotClass = 'bg-emerald-500'
      pillClass = 'border-emerald-200 bg-emerald-50 text-emerald-900'
    }
  }

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <header className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-4">
        <div>
          <h1 className="text-3xl font-bold text-emerald-950">Live Mandi Prices</h1>
          <p className="text-emerald-700 mt-1">
            Track agricultural market prices across India and compare mandi rates before selling your produce.
          </p>
        </div>

        {/* Source & Update-Status Card */}
        <div className="bg-white px-4 py-3 rounded-xl shadow-sm border border-emerald-100 w-full lg:w-auto lg:min-w-[360px]">
          <div className="flex items-center justify-between gap-3">
            <span className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-bold border ${pillClass}`}>
              <span className={`w-2 h-2 rounded-full ${dotClass}`}></span>
              {loading && !metadata ? 'Checking government source...' : statusLabel}
            </span>

            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 transition disabled:opacity-50 cursor-pointer"
              title="Synchronize with AGMARKNET / data.gov.in"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Syncing...' : 'Sync'}
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-600">
            <div>
              <span className="text-gray-400">Source: </span>
              <span className="font-semibold text-emerald-950">AGMARKNET / data.gov.in</span>
            </div>
            <div>
              <span className="text-gray-400">Arrival Date: </span>
              <span className="font-semibold text-gray-800">
                {metadata?.latestArrivalDate || 'Not reported'}
              </span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-gray-400">Last Sync: </span>
              <span className="font-medium text-gray-800">
                {formatDateTime(metadata?.apiRetrievedAt)}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Cached / Delayed / Warning Banner */}
      {metadata?.warning && (
        <div className="bg-amber-50 border border-amber-200 text-amber-950 px-4 py-3 rounded-xl flex items-start gap-3 text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">{metadata.warning}</p>
            {metadata.cacheUpdatedAt && (
              <p className="text-xs text-amber-800 mt-0.5">
                Cached data timestamp: {formatDateTime(metadata.cacheUpdatedAt)}
                {metadata.latestArrivalDate ? ` • Latest market arrival date: ${metadata.latestArrivalDate}` : ''}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Horizontal Filter Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onApply()
        }}
        className="bg-white p-4 md:p-5 rounded-2xl border border-emerald-100 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-emerald-950 font-bold text-sm">
            <SlidersHorizontal className="w-4 h-4 text-emerald-700" />
            <span>Filter Mandi Records</span>
            {loading && (
              <span className="text-xs font-normal text-emerald-700 ml-2 flex items-center gap-1.5">
                <span className="inline-block w-3 h-3 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
                Updating...
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 transition cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-600 transition shadow-sm cursor-pointer disabled:opacity-50"
            >
              Apply Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 1. State */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              State / UT
            </label>
            <select
              value={draft.state}
              onChange={(e) =>
                onDraftChange({
                  state: e.target.value,
                  district: '',
                  market: ''
                })
              }
              className="w-full border border-emerald-200 rounded-lg p-2 text-sm bg-emerald-50/60 text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">All States ({states.length})</option>
              {states.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* 2. District */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              District
            </label>
            <select
              value={draft.district}
              onChange={(e) =>
                onDraftChange({
                  district: e.target.value,
                  market: ''
                })
              }
              className="w-full border border-emerald-200 rounded-lg p-2 text-sm bg-emerald-50/60 text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">
                {draft.state ? `All Districts in ${draft.state} (${districts.length})` : `All Districts (${districts.length})`}
              </option>
              {districts.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Commodity / Crop */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              Commodity / Crop
            </label>
            <select
              value={draft.commodity}
              onChange={(e) =>
                onDraftChange({
                  commodity: e.target.value,
                  variety: ''
                })
              }
              className="w-full border border-emerald-200 rounded-lg p-2 text-sm bg-emerald-50/60 text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">All Commodities ({commodities.length})</option>
              {commodities.map((comm) => (
                <option key={comm} value={comm}>
                  {comm}
                </option>
              ))}
            </select>
          </div>

          {/* 4. Variety */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              Variety
            </label>
            <select
              value={draft.variety}
              onChange={(e) => onDraftChange({ variety: e.target.value })}
              className="w-full border border-emerald-200 rounded-lg p-2 text-sm bg-emerald-50/60 text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">All Varieties</option>
              {varieties.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Market / Mandi */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              Market / Mandi
            </label>
            <select
              value={draft.market}
              onChange={(e) => onDraftChange({ market: e.target.value })}
              className="w-full border border-emerald-200 rounded-lg p-2 text-sm bg-emerald-50/60 text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">All Markets ({markets.length})</option>
              {markets.map((m) => (
                <option key={`${m.market}-${m.district}`} value={m.market}>
                  {m.market} ({m.district})
                </option>
              ))}
            </select>
          </div>

          {/* 6a. Arrival Date From */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              Arrival Date From
            </label>
            <input
              type="date"
              value={draft.dateFrom}
              onChange={(e) => onDraftChange({ dateFrom: e.target.value })}
              className="w-full border border-emerald-200 rounded-lg p-2 text-sm bg-white text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* 6b. Arrival Date To */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              Arrival Date To
            </label>
            <input
              type="date"
              value={draft.dateTo}
              onChange={(e) => onDraftChange({ dateTo: e.target.value })}
              className="w-full border border-emerald-200 rounded-lg p-2 text-sm bg-white text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* 7. Search */}
          <div>
            <label className="block text-[11px] font-semibold text-emerald-900 uppercase tracking-wider mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-emerald-600 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={draft.search}
                onChange={(e) => onDraftChange({ search: e.target.value })}
                placeholder="Crop, market, district, state..."
                className="w-full border border-emerald-200 rounded-lg pl-8 pr-3 py-2 text-sm bg-white text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}
