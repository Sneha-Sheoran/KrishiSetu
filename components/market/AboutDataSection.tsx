'use client'

import { ShieldCheck, ExternalLink } from 'lucide-react'
import type { MandiDatasetMetadata } from '@/lib/mandi/types'

interface AboutDataSectionProps {
  metadata: MandiDatasetMetadata | null
}

function formatTS(iso: string | null | undefined): string {
  if (!iso) return 'Not available'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return 'Not available'
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })
}

export default function AboutDataSection({ metadata }: AboutDataSectionProps) {
  return (
    <section className="bg-emerald-50/60 border border-emerald-100 rounded-2xl p-5 md:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-emerald-700" />
        <h2 className="text-lg font-bold text-emerald-950">About This Data</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs text-gray-700">
        <div className="bg-white p-3.5 rounded-xl border border-emerald-100 space-y-1">
          <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
            Official Source
          </span>
          <p className="font-semibold text-emerald-950">
            {metadata?.sourceName || 'AGMARKNET / Open Government Data (data.gov.in)'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <a
              href={metadata?.agmarknetUrl || 'https://agmarknet.gov.in/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
            >
              AGMARKNET <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={metadata?.sourceUrl || 'https://www.data.gov.in/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium"
            >
              data.gov.in Dataset <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-emerald-100 space-y-1.5">
          <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
            Timestamps & Freshness
          </span>
          <p>
            <strong className="text-gray-900">1. Market arrival date:</strong>{' '}
            {metadata?.latestArrivalDate || 'Not reported'}
          </p>
          <p>
            <strong className="text-gray-900">2. API retrieval time:</strong>{' '}
            {formatTS(metadata?.apiRetrievedAt)}
          </p>
          <p>
            <strong className="text-gray-900">3. App cache update time:</strong>{' '}
            {formatTS(metadata?.cacheUpdatedAt)}
          </p>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-emerald-100 space-y-1.5">
          <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
            Update Frequency & Disclaimer
          </span>
          <p>
            <strong className="text-gray-900">Frequency:</strong>{' '}
            {metadata?.updateFrequency || 'Daily updates as reported by APMC mandis on AGMARKNET'}
          </p>
          <p className="text-gray-600 leading-relaxed">
            Mandi prices shown here are daily government-reported market observations (not second-by-second live tickers) and are not guaranteed future selling prices.
          </p>
        </div>
      </div>
    </section>
  )
}
