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

    return NextResponse.json({
      success: result.metadata.syncStatus !== 'UNAVAILABLE',
      records: result.records,
      total: result.total,
      page: result.page,
      pageSize: result.pageSize,
      totalPages: result.totalPages,
      metadata: result.metadata
    })
  } catch (err: unknown) {
    console.error('[API /api/mandi/prices] Error:', err)
    return NextResponse.json(
      {
        success: false,
        error: 'Unable to retrieve mandi price records.',
        records: [],
        total: 0,
        page: 1,
        pageSize: 12,
        totalPages: 1
      },
      { status: 500 }
    )
  }
}
