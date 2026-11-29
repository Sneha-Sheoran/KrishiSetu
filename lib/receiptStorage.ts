import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import sharp from 'sharp'
import { DB_DIR } from '@/lib/localAuthDb'

export const MAX_RECEIPT_SIZE_BYTES = 15 * 1024 * 1024
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/

export function getReceiptsDir(): string {
  return path.join(DB_DIR, 'receipts')
}

function inferExtension(mimeType: string, originalName?: string): 'jpg' | 'png' | 'webp' {
  const lowerMime = (mimeType || '').toLowerCase()
  if (lowerMime.includes('png')) return 'png'
  if (lowerMime.includes('webp')) return 'webp'
  if (lowerMime.includes('jpeg') || lowerMime.includes('jpg')) return 'jpg'

  const lowerName = (originalName || '').toLowerCase()
  if (lowerName.endsWith('.png')) return 'png'
  if (lowerName.endsWith('.webp')) return 'webp'
  return 'jpg'
}

export function getReceiptMimeType(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  return 'image/jpeg'
}

/**
 * Persists an uploaded receipt image to disk and returns a durable URL path.
 */
export async function saveReceiptFile(
  file: File,
  userId: string
): Promise<{ url: string; filename: string }> {
  if (!file || file.size === 0) {
    throw new Error('The uploaded receipt file is empty.')
  }
  if (file.size > MAX_RECEIPT_SIZE_BYTES) {
    throw new Error('Receipt image exceeds the 15MB limit. Please upload a smaller image.')
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Invalid file format. Please upload JPG, PNG, WebP, or another supported image.')
  }

  const arrayBuffer = await file.arrayBuffer()
  const rawBuffer = Buffer.from(arrayBuffer)
  if (!rawBuffer.length) {
    throw new Error('The uploaded receipt contains no image data.')
  }

  let outputBuffer: Buffer
  let ext: 'jpg' | 'png' | 'webp' = 'jpg'

  try {
    // Normalize orientation, cap dimensions, and compress to JPEG for fast durable viewing
    outputBuffer = await sharp(rawBuffer)
      .rotate()
      .resize({
        width: 2000,
        height: 2000,
        fit: 'inside',
        withoutEnlargement: true
      })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer()
    ext = 'jpg'
  } catch {
    // Fallback to raw image bytes if sharp cannot transcode a specific format
    outputBuffer = rawBuffer
    ext = inferExtension(file.type, file.name)
  }

  const receiptsDir = getReceiptsDir()
  fs.mkdirSync(receiptsDir, { recursive: true })

  const safeUserId = String(userId || 'farmer').replace(/[^a-zA-Z0-9_-]/g, '') || 'farmer'
  const filename = `${safeUserId}_${crypto.randomUUID()}.${ext}`
  const targetPath = path.join(receiptsDir, filename)

  fs.writeFileSync(targetPath, outputBuffer)

  return {
    filename,
    url: `/api/records/receipts/${filename}`
  }
}

/**
 * Safely reads a stored receipt image from disk by filename.
 */
export function readReceiptFile(filename: string): { buffer: Buffer; mimeType: string } | null {
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    return null
  }
  const filePath = path.join(getReceiptsDir(), filename)
  if (!fs.existsSync(filePath)) {
    return null
  }
  return {
    buffer: fs.readFileSync(filePath),
    mimeType: getReceiptMimeType(filename)
  }
}
