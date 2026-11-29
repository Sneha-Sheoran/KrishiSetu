import { NextResponse } from 'next/server'
import { getAvailableStates, getDailyMandiDataset } from '@/lib/mandi/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { records, metadata } = await getDailyMandiDataset()
    const states = getAvailableStates(records)
    return NextResponse.json({ success: true, states, metadata })
  } catch (err: unknown) {
    console.error('[API /api/mandi/states] Error:', err)
    return NextResponse.json({ success: false, states: [], error: 'Failed to load states.' }, { status: 500 })
  }
}
