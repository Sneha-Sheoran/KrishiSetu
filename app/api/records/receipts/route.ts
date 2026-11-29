import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { saveReceiptFile } from '@/lib/receiptStorage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Please log in as a farmer to upload receipts.' },
        { status: 401 }
      )
    }

    const contentType = request.headers.get('content-type') || ''
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { success: false, error: 'Invalid request. Please upload a receipt using multipart/form-data.' },
        { status: 400 }
      )
    }

    const formData = await request.formData()
    const uploaded =
      formData.get('receipt') ??
      formData.get('file') ??
      formData.get('image')

    if (!(uploaded instanceof File)) {
      return NextResponse.json(
        { success: false, error: 'No receipt file was provided.' },
        { status: 400 }
      )
    }

    const saved = await saveReceiptFile(uploaded, user.id)

    return NextResponse.json(
      {
        success: true,
        url: saved.url,
        filename: saved.filename
      },
      { status: 200 }
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save receipt image.'
    return NextResponse.json(
      { success: false, error: message },
      { status: 400 }
    )
  }
}
