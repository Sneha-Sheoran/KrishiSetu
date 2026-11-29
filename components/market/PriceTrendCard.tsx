'use client'

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts'
import { TrendingUp, Info } from 'lucide-react'
import type { MandiTrendPoint, MandiTrendsResult } from '@/lib/mandi/types'

interface PriceTrendCardProps {
  trends: MandiTrendsResult | null
  periodDays: 7 | 15 | 30 | 90
  loading: boolean
  onPeriodChange: (days: 7 | 15 | 30 | 90) => void
}

const PERIOD_OPTIONS: Array<{ days: 7 | 15 | 30 | 90; label: string }> = [
  { days: 7, label: '7d' },
  { days: 15, label: '15d' },
  { days: 30, label: '30d' },
  { days: 90, label: '90d' }
]

interface TrendTooltipProps {
  active?: boolean
  payload?: Array<{ payload: MandiTrendPoint }>
}

function CustomTrendTooltip({ active, payload }: TrendTooltipProps) {
  if (!active || !payload || payload.length === 0) return null
  const pt = payload[0].payload
  return (
    <div className="bg-white border border-emerald-200 rounded-xl shadow-md p-3 text-xs space-y-1">
      <p className="font-bold text-emerald-950">{pt.date}</p>
      <p className="text-emerald-700 font-extrabold">
        Modal: ₹{pt.modalPrice.toLocaleString('en-IN')}/q
      </p>
      {pt.minPrice !== null && (
        <p className="text-gray-600">Min: ₹{pt.minPrice.toLocaleString('en-IN')}/q</p>
      )}
      {pt.maxPrice !== null && (
        <p className="text-gray-600">Max: ₹{pt.maxPrice.toLocaleString('en-IN')}/q</p>
      )}
      <p className="text-[11px] text-gray-500 pt-0.5 border-t border-gray-100">
        {pt.market}
        {pt.variety ? ` • ${pt.variety}` : ''}
      </p>
    </div>
  )
}

export default function PriceTrendCard({
  trends,
  periodDays,
  loading,
  onPeriodChange
}: PriceTrendCardProps) {
  const points = trends?.points || []

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-5 md:p-6 space-y-4">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <h3 className="font-bold text-emerald-950 flex items-center gap-2 text-base">
            <TrendingUp className="w-5 h-5 text-emerald-600" />
            {periodDays}-Day Price Trend
          </h3>
          {trends?.commodity && (
            <p className="text-xs text-emerald-700 mt-0.5">
              {trends.commodity}
              {trends.market ? ` • ${trends.market}` : ' • Matching markets avg'}
              {trends.variety ? ` (${trends.variety})` : ''}
            </p>
          )}
        </div>

        <div className="inline-flex bg-emerald-50 p-1 rounded-lg border border-emerald-100">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => onPeriodChange(opt.days)}
              disabled={loading}
              className={`px-2 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                periodDays === opt.days
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-emerald-800 hover:bg-emerald-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-52 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-700" />
        </div>
      ) : points.length === 0 ? (
        <div className="h-52 flex flex-col items-center justify-center text-center bg-emerald-50/40 rounded-xl border border-emerald-100 p-4">
          <TrendingUp className="w-8 h-8 text-emerald-300 mb-2" />
          <p className="text-sm font-semibold text-emerald-950">No Historical Trend Data</p>
          <p className="text-xs text-gray-500 mt-1">
            {trends?.explanation || 'No verified historical AGMARKNET observations match your current selection.'}
          </p>
        </div>
      ) : (
        <>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis
                  dataKey="displayDate"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#6b7280' }}
                  dy={8}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#6b7280' }}
                  width={56}
                  tickFormatter={(val: number) => `₹${val.toLocaleString('en-IN')}`}
                />
                <Tooltip content={<CustomTrendTooltip />} />
                <Line
                  type="monotone"
                  dataKey="modalPrice"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#059669', strokeWidth: 2, stroke: '#ffffff' }}
                  activeDot={{ r: 6, fill: '#047857' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {trends?.explanation && (
            <div className="flex items-start gap-2 bg-emerald-50 text-emerald-900 border border-emerald-100 p-3 rounded-xl text-xs">
              <Info className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
              <p>{trends.explanation}</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
