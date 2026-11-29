'use client'

import { ArrowUpRight, ArrowDownRight, Minus, Award, TrendingUp, TrendingDown, Calculator, Info } from 'lucide-react'
import type { MandiInsightsResult } from '@/lib/mandi/types'

interface MarketInsightsSectionProps {
  insights: MandiInsightsResult | null
  loading: boolean
}

function formatINR(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not reported'
  return `₹${value.toLocaleString('en-IN')}`
}

export default function MarketInsightsSection({ insights, loading }: MarketInsightsSectionProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-emerald-950">Market Insights</h2>
          <p className="text-xs text-emerald-700">
            {insights?.commodity
              ? `Calculated from ${insights.observationCount} verified AGMARKNET observations for ${insights.commodity}${insights.variety ? ` (${insights.variety})` : ''}.`
              : 'Price intelligence calculated strictly from verified government records.'}
          </p>
        </div>
        {insights?.dateRange.from && insights?.dateRange.to && (
          <span className="text-xs text-gray-500">
            Observation window: {insights.dateRange.from}
            {insights.dateRange.from !== insights.dateRange.to ? ` to ${insights.dateRange.to}` : ''}
          </span>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-32 bg-white rounded-2xl border border-emerald-100 animate-pulse" />
          ))}
        </div>
      ) : !insights || (!insights.highestModal && insights.insufficientReason) ? (
        <div className="bg-emerald-50/60 border border-emerald-100 rounded-2xl p-6 text-sm text-emerald-900">
          {insights?.insufficientReason || 'Insufficient data for comparison.'}
        </div>
      ) : (
        <>
          {/* Insight Cards A, B, C, D */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* A. Highest Modal Price */}
            <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                  Highest Modal Price
                </span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              {insights.highestModal ? (
                <>
                  <p className="text-2xl font-extrabold text-emerald-800">
                    {formatINR(insights.highestModal.modal_price)}
                    <span className="text-xs font-normal text-gray-500"> /q</span>
                  </p>
                  <p className="text-xs font-semibold text-gray-900 truncate">
                    {insights.highestModal.market}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {insights.highestModal.district}, {insights.highestModal.state} • {insights.highestModal.arrival_date}
                  </p>
                </>
              ) : (
                <p className="text-sm text-gray-500">Not reported</p>
              )}
            </div>

            {/* B. Lowest Modal Price */}
            <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                  Lowest Modal Price
                </span>
                <TrendingDown className="w-4 h-4 text-amber-600" />
              </div>
              {insights.lowestModal ? (
                <>
                  <p className="text-2xl font-extrabold text-emerald-950">
                    {formatINR(insights.lowestModal.modal_price)}
                    <span className="text-xs font-normal text-gray-500"> /q</span>
                  </p>
                  <p className="text-xs font-semibold text-gray-900 truncate">
                    {insights.lowestModal.market}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {insights.lowestModal.district}, {insights.lowestModal.state} • {insights.lowestModal.arrival_date}
                  </p>
                </>
              ) : (
                <p className="text-sm text-gray-500">Not reported</p>
              )}
            </div>

            {/* C. Average Modal Price */}
            <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                  Average Modal Price
                </span>
                <Calculator className="w-4 h-4 text-emerald-600" />
              </div>
              {insights.averageModal ? (
                <>
                  <p className="text-2xl font-extrabold text-emerald-950">
                    {formatINR(insights.averageModal.value)}
                    <span className="text-xs font-normal text-gray-500"> /q</span>
                  </p>
                  <p className="text-[11px] text-gray-600 leading-relaxed">
                    {insights.averageModal.calculationNote}
                  </p>
                </>
              ) : (
                <p className="text-sm text-gray-500">Insufficient observations</p>
              )}
            </div>

            {/* D. Price Movement */}
            <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
                  Price Movement
                </span>
                {insights.priceMovement ? (
                  insights.priceMovement.diff > 0 ? (
                    <ArrowUpRight className="w-4 h-4 text-emerald-600" />
                  ) : insights.priceMovement.diff < 0 ? (
                    <ArrowDownRight className="w-4 h-4 text-rose-600" />
                  ) : (
                    <Minus className="w-4 h-4 text-gray-500" />
                  )
                ) : (
                  <Minus className="w-4 h-4 text-gray-400" />
                )}
              </div>

              {insights.priceMovement ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`text-2xl font-extrabold ${
                        insights.priceMovement.diff > 0
                          ? 'text-emerald-700'
                          : insights.priceMovement.diff < 0
                          ? 'text-rose-600'
                          : 'text-gray-700'
                      }`}
                    >
                      {insights.priceMovement.diff > 0 ? '+' : ''}
                      ₹{insights.priceMovement.diff.toLocaleString('en-IN')}
                    </span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                        insights.priceMovement.diff > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : insights.priceMovement.diff < 0
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {insights.priceMovement.percentChange > 0 ? '+' : ''}
                      {insights.priceMovement.percentChange}%
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-gray-900 truncate">
                    {insights.priceMovement.market}
                    {insights.priceMovement.variety ? ` (${insights.priceMovement.variety})` : ''}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    {insights.priceMovement.previousDate} ({formatINR(insights.priceMovement.previousPrice)}) &rarr;{' '}
                    {insights.priceMovement.latestDate} ({formatINR(insights.priceMovement.latestPrice)})
                  </p>
                </>
              ) : (
                <p className="text-xs text-gray-500 leading-relaxed">
                  {insights.priceMovementNote || 'No comparable earlier date available for the same market and variety.'}
                </p>
              )}
            </div>
          </div>

          {/* E. Best Available Market Comparison */}
          <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm overflow-hidden">
            <div className="p-4 md:p-5 border-b border-emerald-100 bg-emerald-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-emerald-700" />
                <h3 className="font-bold text-emerald-950 text-base">
                  Best Available Market Comparison
                </h3>
              </div>
              <span className="text-xs text-emerald-800 font-medium">
                {insights.commodity}
                {insights.variety ? ` • ${insights.variety}` : ''}
              </span>
            </div>

            {insights.rankedMarkets.length < 2 ? (
              <div className="p-6 text-sm text-gray-600">
                Insufficient data for comparison.
              </div>
            ) : (
              <div className="p-4 md:p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {insights.rankedMarkets.map((m) => (
                    <div
                      key={`${m.rank}-${m.market}-${m.variety || ''}-${m.arrival_date}`}
                      className="flex items-center justify-between p-3 rounded-xl border border-emerald-100 bg-emerald-50/20 gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                          #{m.rank}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-emerald-950 text-sm truncate">{m.market}</p>
                          <p className="text-xs text-gray-500 truncate">
                            {m.district}, {m.state} • {m.arrival_date}
                            {m.variety ? ` • ${m.variety}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="font-extrabold text-emerald-700 text-sm whitespace-nowrap">
                        {formatINR(m.modal_price)}/q
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-start gap-2.5 bg-emerald-50/70 border border-emerald-100 text-emerald-900 p-3.5 rounded-xl text-xs">
                  <Info className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
                  <p>{insights.comparisonDisclaimer}</p>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
