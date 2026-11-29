'use client'

import { useState } from 'react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from 'recharts'
import { Scale, AlertCircle, X } from 'lucide-react'
import type { MandiPriceRecord } from '@/lib/mandi/types'

interface CompareMandiSectionProps {
  commodity: string
  variety: string
  records: MandiPriceRecord[]
}

function formatINR(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'Not reported'
  return `₹${val.toLocaleString('en-IN')}`
}

export default function CompareMandiSection({
  commodity,
  variety,
  records
}: CompareMandiSectionProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Build unique market-record options for the active commodity & variety
  const eligibleRecords: MandiPriceRecord[] = []
  const seenMarketKey = new Set<string>()
  for (const r of records) {
    if (commodity && r.commodity.toLowerCase() !== commodity.toLowerCase()) continue
    if (variety && variety.toLowerCase() !== 'all') {
      const rVar = (r.variety || 'Not reported').toLowerCase()
      if (rVar !== variety.toLowerCase()) continue
    }
    const key = `${r.market.toLowerCase()}|${r.district.toLowerCase()}|${r.state.toLowerCase()}`
    if (!seenMarketKey.has(key)) {
      seenMarketKey.add(key)
      eligibleRecords.push(r)
    }
  }

  // Keep valid user selection, or auto-select up to 3 top markets when commodity has multiple markets
  const validSelected = selectedIds
    .map((id) => eligibleRecords.find((r) => r.id === id))
    .filter((r): r is MandiPriceRecord => Boolean(r))

  const comparedRecords =
    validSelected.length > 0 ? validSelected.slice(0, 3) : eligibleRecords.slice(0, 3)

  const uniqueDates = Array.from(new Set(comparedRecords.map((r) => r.arrival_date)))
  const hasMixedDates = uniqueDates.length > 1

  const chartData = comparedRecords.map((r) => ({
    marketLabel: `${r.market} (${r.arrival_date})`,
    shortMarket: r.market,
    min_price: r.min_price ?? 0,
    modal_price: r.modal_price ?? 0,
    max_price: r.max_price ?? 0,
    arrival_date: r.arrival_date
  }))

  const handleToggleMarket = (id: string) => {
    setSelectedIds((prev) => {
      const activeIds = prev.length > 0 ? prev : comparedRecords.map((c) => c.id)
      if (activeIds.includes(id)) {
        return activeIds.filter((item) => item !== id)
      }
      if (activeIds.length >= 3) {
        return [...activeIds.slice(1), id]
      }
      return [...activeIds, id]
    })
  }

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-5 md:p-6 space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-emerald-950 flex items-center gap-2">
            <Scale className="w-5 h-5 text-emerald-700" />
            Compare Mandi Prices
          </h2>
          <p className="text-xs text-emerald-700 mt-0.5">
            Compare up to 3 markets side-by-side for{' '}
            <strong>{commodity || 'the selected commodity'}</strong>
            {variety ? ` (${variety})` : ''}.
          </p>
        </div>

        {commodity && eligibleRecords.length > 1 && (
          <div className="flex items-center gap-2">
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) handleToggleMarket(e.target.value)
              }}
              className="border border-emerald-200 rounded-lg px-3 py-1.5 text-xs bg-emerald-50/70 text-emerald-950 outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">+ Add / Swap market to compare (max 3)</option>
              {eligibleRecords.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.market} — {r.district}, {r.state} (₹{(r.modal_price ?? 0).toLocaleString('en-IN')})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!commodity ? (
        <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-5 text-sm text-emerald-900">
          Select a specific commodity in the filters above to compare prices across up to 3 mandis.
        </div>
      ) : comparedRecords.length === 0 ? (
        <div className="bg-emerald-50/50 border border-emerald-100 rounded-xl p-5 text-sm text-gray-600">
          No matching markets available to compare for the active filters.
        </div>
      ) : (
        <>
          {hasMixedDates && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs">
              <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <span>
                Note: The selected markets report different arrival dates ({uniqueDates.join(', ')}). Each market&apos;s exact arrival date is shown below.
              </span>
            </div>
          )}

          {/* Selected Comparison Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {comparedRecords.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/30 space-y-2.5 relative"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-emerald-950 text-sm">{r.market}</h4>
                    <p className="text-xs text-gray-500">
                      {r.district}, {r.state}
                    </p>
                  </div>
                  {comparedRecords.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleToggleMarket(r.id)}
                      className="p-1 rounded-md hover:bg-emerald-100 text-gray-400 hover:text-gray-700 cursor-pointer"
                      title="Remove from comparison"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs bg-white p-2.5 rounded-lg border border-emerald-100">
                  <div>
                    <span className="text-[10px] text-gray-400 block">Min</span>
                    <span className="font-semibold text-gray-700">{formatINR(r.min_price)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-400 block">Modal</span>
                    <span className="font-extrabold text-emerald-700">{formatINR(r.modal_price)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-400 block">Max</span>
                    <span className="font-semibold text-gray-700">{formatINR(r.max_price)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-gray-500">
                  <span>Variety: {r.variety || 'Not reported'}</span>
                  <span className="font-medium text-gray-700">Arrival: {r.arrival_date}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Comparison Bar Chart */}
          <div className="h-64 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis
                  dataKey="marketLabel"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#374151' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#6b7280' }}
                  width={60}
                  tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
                />
                <Tooltip
                  formatter={(value) => `₹${Number(value ?? 0).toLocaleString('en-IN')}/q`}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="min_price" name="Min (₹/q)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="modal_price" name="Modal (₹/q)" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="max_price" name="Max (₹/q)" fill="#34d399" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  )
}
