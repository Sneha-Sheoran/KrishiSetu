import { NextResponse } from 'next/server'
import { getMandiTrends } from '@/lib/mandi/service'
import { parseMandiFilterParams } from '@/lib/mandi/queryHelpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { params } = parseMandiFilterParams(searchParams)
    const periodRaw = Number(searchParams.get('period')) || 7

    const result = await getMandiTrends({
      commodity: params.commodity,
      state: params.state,
      district: params.district,
      market: params.market,
      variety: params.variety,
      periodDays: periodRaw
    })

    return NextResponse.json({
      success: result.metadata.syncStatus !== 'UNAVAILABLE',
      trends: result.trends,
      metadata: result.metadata
    })
  } catch (err: unknown) {
    console.error('[API /api/mandi/trends] Error:', err)
    return NextResponse.json(
      { success: false, error: 'Failed to load historical price trends.' },
      { status: 500 }
    )
  }
}
