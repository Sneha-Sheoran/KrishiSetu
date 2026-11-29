import { NextResponse } from 'next/server'
import { getAvailableVarieties, getDailyMandiDataset } from '@/lib/mandi/service'
import { parseMandiFilterParams } from '@/lib/mandi/queryHelpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { params } = parseMandiFilterParams(searchParams)
    const { records, metadata } = await getDailyMandiDataset()
    const varieties = getAvailableVarieties(records, {
      state: params.state,
      district: params.district,
      commodity: params.commodity,
      market: params.market
    })
    return NextResponse.json({ success: true, varieties, metadata })
  } catch (err: unknown) {
    console.error('[API /api/mandi/varieties] Error:', err)
    return NextResponse.json({ success: false, varieties: [], error: 'Failed to load varieties.' }, { status: 500 })
  }
}
