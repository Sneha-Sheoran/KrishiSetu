import { NextResponse } from 'next/server'
import { getAvailableCommodities, getDailyMandiDataset } from '@/lib/mandi/service'
import { parseMandiFilterParams } from '@/lib/mandi/queryHelpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { params } = parseMandiFilterParams(searchParams)
    const { records, metadata } = await getDailyMandiDataset()
    const commodities = getAvailableCommodities(records, {
      state: params.state,
      district: params.district,
      market: params.market
    })
    return NextResponse.json({ success: true, commodities, metadata })
  } catch (err: unknown) {
    console.error('[API /api/mandi/commodities] Error:', err)
    return NextResponse.json({ success: false, commodities: [], error: 'Failed to load commodities.' }, { status: 500 })
  }
}
