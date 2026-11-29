import { NextResponse } from 'next/server'
import { getMandiInsights } from '@/lib/mandi/service'
import { parseMandiFilterParams } from '@/lib/mandi/queryHelpers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { params } = parseMandiFilterParams(searchParams)

    const result = await getMandiInsights(params)

    return NextResponse.json({
      success: result.metadata.syncStatus !== 'UNAVAILABLE',
      insights: result.insights,
      metadata: result.metadata
    })
  } catch (err: unknown) {
    console.error('[API /api/mandi/insights] Error:', err)
    return NextResponse.json(
      { success: false, error: 'Failed to compute market insights.' },
      { status: 500 }
    )
  }
}
