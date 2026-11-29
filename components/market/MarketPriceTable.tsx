'use client'

import { Store, ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react'
import type { MandiPriceRecord, MandiSortField, MandiSortOrder } from '@/lib/mandi/types'

interface MarketPriceTableProps {
  records: MandiPriceRecord[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  sortBy: MandiSortField
  sortOrder: MandiSortOrder
  loading: boolean
  onSortChange: (field: MandiSortField) => void
  onPageChange: (nextPage: number) => void
  onResetFilters: () => void
}

function formatRupees(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Not reported'
  }
  return `₹${value.toLocaleString('en-IN')}`
}

export default function MarketPriceTable({
  records,
  total,
  page,
  pageSize,
  totalPages,
  sortBy,
  sortOrder,
  loading,
  onSortChange,
  onPageChange,
  onResetFilters
}: MarketPriceTableProps) {
  const renderSortIcon = (field: MandiSortField) => {
    if (sortBy !== field) return <ArrowUpDown className="w-3.5 h-3.5 text-emerald-500/70" />
    return sortOrder === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-emerald-800" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-emerald-800" />
    )
  }

  const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1
  const endIdx = Math.min(total, page * pageSize)

  if (loading && records.length === 0) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-6 space-y-3">
        <div className="h-6 bg-emerald-50 rounded w-1/3 animate-pulse" />
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-12 bg-gray-100 rounded-xl animate-pulse" />
        ))}
      </div>
    )
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 overflow-hidden flex flex-col">
      {/* Table Top Bar */}
      <div className="px-4 py-3 bg-emerald-50/60 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-emerald-900">
          {total === 0
            ? '0 matching mandi records'
            : `Showing ${startIdx}–${endIdx} of ${total.toLocaleString('en-IN')} verified records`}
        </div>

        {/* Mobile Sort Selector */}
        <div className="flex items-center gap-2 md:hidden text-xs">
          <span className="text-gray-500">Sort:</span>
          <select
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field] = e.target.value.split(':') as [MandiSortField, MandiSortOrder]
              onSortChange(field)
            }}
            className="border border-emerald-200 rounded-lg px-2 py-1 bg-white text-emerald-950 font-medium"
          >
            <option value="modal_price:desc">Modal Price (High–Low)</option>
            <option value="modal_price:asc">Modal Price (Low–High)</option>
            <option value="market:asc">Market Name (A–Z)</option>
            <option value="commodity:asc">Commodity (A–Z)</option>
            <option value="arrival_date:desc">Arrival Date (Latest)</option>
          </select>
        </div>
      </div>

      {records.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <Store className="w-10 h-10 text-emerald-300 mx-auto" />
          <h3 className="text-lg font-bold text-emerald-950">No Matching Market Records</h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto">
            AGMARKNET / data.gov.in returned no reported records for your current filter or arrival date selection.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-2 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-emerald-50 text-emerald-900 border-b border-emerald-100 text-xs uppercase tracking-wider">
                  <th className="p-3.5 font-bold">
                    <button
                      type="button"
                      onClick={() => onSortChange('market')}
                      className="inline-flex items-center gap-1 hover:text-emerald-700 cursor-pointer"
                    >
                      Mandi / Market {renderSortIcon('market')}
                    </button>
                  </th>
                  <th className="p-3.5 font-bold">District</th>
                  <th className="p-3.5 font-bold">
                    <button
                      type="button"
                      onClick={() => onSortChange('commodity')}
                      className="inline-flex items-center gap-1 hover:text-emerald-700 cursor-pointer"
                    >
                      Commodity {renderSortIcon('commodity')}
                    </button>
                  </th>
                  <th className="p-3.5 font-bold">Variety</th>
                  <th className="p-3.5 font-bold whitespace-nowrap">Min (₹/q)</th>
                  <th className="p-3.5 font-bold whitespace-nowrap">Max (₹/q)</th>
                  <th className="p-3.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSortChange('modal_price')}
                      className="inline-flex items-center gap-1 hover:text-emerald-700 cursor-pointer"
                    >
                      Modal (₹/q) {renderSortIcon('modal_price')}
                    </button>
                  </th>
                  <th className="p-3.5 font-bold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSortChange('arrival_date')}
                      className="inline-flex items-center gap-1 hover:text-emerald-700 cursor-pointer"
                    >
                      Arrival Date {renderSortIcon('arrival_date')}
                    </button>
                  </th>
                  <th className="p-3.5 font-bold">Data Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {records.map((item) => (
                  <tr key={item.id} className="hover:bg-emerald-50/40 transition">
                    <td className="p-3.5">
                      <div className="flex items-center gap-2.5">
                        <Store className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                        <div>
                          <p className="font-bold text-emerald-950">{item.market}</p>
                          <p className="text-xs text-gray-500">{item.state}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 text-gray-700">{item.district || 'Not reported'}</td>
                    <td className="p-3.5 font-semibold text-gray-900">{item.commodity}</td>
                    <td className="p-3.5 text-gray-600">
                      {item.variety ? item.variety : <span className="text-gray-400 italic">Not reported</span>}
                    </td>
                    <td className="p-3.5 text-gray-600 whitespace-nowrap">{formatRupees(item.min_price)}</td>
                    <td className="p-3.5 text-gray-600 whitespace-nowrap">{formatRupees(item.max_price)}</td>
                    <td className="p-3.5 font-extrabold text-emerald-700 whitespace-nowrap text-base">
                      {formatRupees(item.modal_price)}
                    </td>
                    <td className="p-3.5 text-gray-600 whitespace-nowrap text-xs">
                      {item.arrival_date || 'Not reported'}
                    </td>
                    <td className="p-3.5 text-xs text-gray-500 whitespace-nowrap">{item.data_source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact Market Cards */}
          <div className="md:hidden divide-y divide-gray-100">
            {records.map((item) => (
              <div key={item.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <Store className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-bold text-emerald-950 text-sm truncate">{item.market}</p>
                      <p className="text-xs text-gray-500">
                        {item.district || 'Not reported'}, {item.state}
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <span className="text-[10px] uppercase text-gray-400 block">Modal</span>
                    <span className="font-extrabold text-emerald-700 text-base">
                      {formatRupees(item.modal_price)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="bg-emerald-50 text-emerald-900 font-semibold px-2 py-0.5 rounded-md border border-emerald-100">
                    {item.commodity}
                  </span>
                  <span className="text-gray-600">
                    Variety: {item.variety || 'Not reported'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-xs bg-gray-50 p-2 rounded-lg">
                  <div>
                    <span className="text-gray-400 block text-[10px]">Min</span>
                    <span className="font-semibold text-gray-700">{formatRupees(item.min_price)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px]">Max</span>
                    <span className="font-semibold text-gray-700">{formatRupees(item.max_price)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px]">Arrival</span>
                    <span className="font-medium text-gray-700">{item.arrival_date || 'Not reported'}</span>
                  </div>
                </div>
                <p className="text-[10px] text-gray-400">Source: {item.data_source}</p>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-emerald-100 bg-gray-50/70 flex items-center justify-between gap-2 text-xs">
              <span className="text-gray-600">
                Page <strong>{page}</strong> of <strong>{totalPages}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => onPageChange(page - 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-900 font-semibold hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => onPageChange(page + 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-900 font-semibold hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
