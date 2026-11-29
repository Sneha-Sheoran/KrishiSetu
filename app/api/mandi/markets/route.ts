import { NextResponse } from 'next/server'
import { getAvailableMarkets, getDailyMandiDataset } from '@/lib/mandi/service'
import { parseMandiFilterParams } from '@/lib/mandi/queryHelpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { params } = parseMandiFilterParams(searchParams)
    const { records, metadata } = await getDailyMandiDataset()
    const markets = getAvailableMarkets(records, {
      state: params.state,
      district: params.district,
      commodity: params.commodity
    })
    return NextResponse.json({ success: true, markets, metadata })
  } catch (err: unknown) {
    console.error('[API /api/mandi/markets] Error:', err)
    return NextResponse.json({ success: false, markets: [], error: 'Failed to load markets.' }, { status: 500 })
  }
}
