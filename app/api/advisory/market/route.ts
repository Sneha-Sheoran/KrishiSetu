import { NextResponse } from 'next/server'
import { getFilteredMandiPrices } from '@/lib/mandi/service'
import { parseMandiFilterParams } from '@/lib/mandi/queryHelpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { params, forceRefresh } = parseMandiFilterParams(searchParams)

    const result = await getFilteredMandiPrices({ ...params, forceRefresh })

    if (result.metadata.syncStatus === 'UNAVAILABLE' && result.records.length === 0) {
      return NextResponse.json(
        {
          status: 'ERROR',
          message: result.metadata.warning || 'Market data temporarily unavailable.',
          metadata: result.metadata,
          data: []
        },
        { status: 503 }
      )
    }

    return NextResponse.json({
      status: 'SUCCESS',
      source: result.metadata.sourceName,
      isLive: result.metadata.syncStatus === 'UPDATED',
      last_updated: result.metadata.apiRetrievedAt || result.metadata.cacheUpdatedAt,
      metadata: result.metadata,
      total: result.total,
      data: result.records
    })
  } catch (err: unknown) {
    console.error('[API /api/advisory/market] Error:', err)
    return NextResponse.json(
      { status: 'ERROR', message: 'Market data temporarily unavailable.' },
      { status: 503 }
    )
  }
}
