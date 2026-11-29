import { NextResponse } from 'next/server'
import { readReceiptFile } from '@/lib/receiptStorage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface RouteContext {
  params: Promise<{ filename: string }>
}

export async function GET(_request: Request, context: RouteContext) {
  const { filename } = await context.params
  const result = readReceiptFile(filename)

  if (!result) {
    return NextResponse.json({ error: 'Receipt not found' }, { status: 404 })
  }

  return new NextResponse(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      'Content-Type': result.mimeType,
      'Cache-Control': 'public, max-age=31536000, immutable'
    }
  })
}
