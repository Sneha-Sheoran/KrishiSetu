import { NextResponse } from 'next/server'
import { getAvailableDistricts, getDailyMandiDataset } from '@/lib/mandi/service'
import { parseMandiFilterParams } from '@/lib/mandi/queryHelpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { params } = parseMandiFilterParams(searchParams)
    const { records, metadata } = await getDailyMandiDataset()
    const districts = getAvailableDistricts(records, params.state)
    return NextResponse.json({ success: true, districts, metadata })
  } catch (err: unknown) {
    console.error('[API /api/mandi/districts] Error:', err)
    return NextResponse.json({ success: false, districts: [], error: 'Failed to load districts.' }, { status: 500 })
  }
}
