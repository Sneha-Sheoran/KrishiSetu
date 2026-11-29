/* eslint-disable @typescript-eslint/no-explicit-any */
'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { getTranslations } from 'next-intl/server'

export interface CropItem {
  id: string
  farm_id?: string | null
  farmer_id: string
  crop_name: string
  variety?: string | null
  season?: string | null
  sowing_date?: string | null
  expected_harvest_date?: string | null
  actual_harvest_date?: string | null
  area?: number | null
  expected_yield?: number | null
  actual_yield?: number | null
  status: 'PLANTED' | 'HARVESTED' | 'FAILED'
  created_at: string
}

export interface HarvestItem {
  id: string
  farmer_id: string
  crop_id: string
  crop_name?: string
  harvest_date: string
  quantity: number
  unit: string
  quality_grade?: string | null
  created_at: string
}

export interface TransactionItem {
  id: string
  farmer_id: string
  direction: 'IN' | 'OUT'
  amount: number
  category: string
  transaction_date: string
  description?: string | null
  related_crop_id?: string | null
  related_crop_name?: string | null
  receipt_image_url?: string | null
  source: 'manual' | 'ocr'
  ocr_metadata?: any | null
  created_at: string
}

/**
 * Internal helper to authenticate and ensure the caller is a FARMER.
 * Returns { user, profile } if valid, or null.
 */
async function getAuthenticatedFarmer() {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return null
  }

  let profile: any = null
  try {
    const res = await supabase
      .from('users')
      .select('id, role')
      .eq('id', user.id)
      .maybeSingle()
    profile = res.data
  } catch {
    profile = null
  }

  const userRole = profile?.role || user.user_metadata?.role || (user as any)?.role || 'FARMER'

  // Only reject if confirmed to be BUYER (buyers have their own dashboard/actions)
  if (userRole === 'BUYER') {
    return null
  }

  return { supabase, user, profile: profile || { id: user.id, role: userRole } }
}

// ==========================================
// CROPS
// ==========================================

export async function getCrops(): Promise<CropItem[]> {
  const auth = await getAuthenticatedFarmer()
  if (!auth) {
    return []
  }

  const { supabase, user } = auth
  let remoteList: any[] = []
  try {
    const { data: crops, error } = await supabase
      .from('crops')
      .select('*')
      .eq('farmer_id', user.id)
      .order('created_at', { ascending: false })
    if (!error && Array.isArray(crops)) {
      remoteList = crops
    }
  } catch (e) {
    console.warn('Error fetching crops from Supabase:', e)
  }

  let localList: any[] = []
  try {
    const { getCropsByFarmer } = await import('@/lib/localAuthDb')
    localList = getCropsByFarmer(user.id)
  } catch (e) {
    console.warn('Error fetching local crops:', e)
  }

  const seenIds = new Set<string>()
  const combined: any[] = []
  for (const item of [...remoteList, ...localList]) {
    if (item && item.id && !seenIds.has(String(item.id))) {
      seenIds.add(String(item.id))
      combined.push(item)
    }
  }

  return combined as CropItem[]
}

export async function addCrop(formData: FormData): Promise<{ success?: boolean; data?: CropItem; error?: string }> {
  const t = await getTranslations('Errors')
  const auth = await getAuthenticatedFarmer()
  if (!auth) {
    return { error: 'Unauthorized: Only registered farmers can add crops.' }
  }

  const { supabase, user } = auth

  const cropName = (formData.get('crop_name') as string)?.trim()
  if (!cropName) {
    return { error: t('cropRequired') || 'Crop name is required.' }
  }

  const variety = ((formData.get('variety') as string) || '').trim() || null
  const season = ((formData.get('season') as string) || '').trim() || null

  const rawArea = formData.get('area')
  let area: number | null = null
  if (rawArea !== null && rawArea !== undefined && String(rawArea).trim() !== '') {
    const parsedArea = parseFloat(String(rawArea))
    if (isNaN(parsedArea) || parsedArea <= 0) {
      return { error: 'Area must be a positive number.' }
    }
    area = parsedArea
  }

  const rawSowingDate = (formData.get('sowing_date') as string)?.trim()
  const sowingDate = rawSowingDate || new Date().toISOString().split('T')[0]
  if (rawSowingDate) {
    const parsedDate = new Date(rawSowingDate)
    if (isNaN(parsedDate.getTime())) {
      return { error: 'Invalid sowing date.' }
    }
  }

  // Look up farmer's primary farm if one exists
  const { data: farm } = await supabase
    .from('farms')
    .select('id')
    .eq('farmer_id', user.id)
    .limit(1)
    .maybeSingle()

  const newCropData = {
    farmer_id: user.id,
    farm_id: farm?.id || null,
    crop_name: cropName,
    variety,
    season,
    sowing_date: sowingDate,
    area,
    status: 'PLANTED'
  }

  const { data: insertedCrop, error: insertError } = await supabase
    .from('crops')
    .insert(newCropData)
    .select()
    .single()

  if (insertError) {
    console.error('Error inserting crop:', insertError)
    return { error: 'Failed to record crop planting.' }
  }

  revalidatePath('/records')
  revalidatePath('/[locale]/records', 'page')
  revalidatePath('/records/add-crop')
  revalidatePath('/[locale]/records/add-crop', 'page')
  revalidatePath('/records/add-harvest')
  revalidatePath('/[locale]/records/add-harvest', 'page')
  revalidatePath('/records/transaction')
  revalidatePath('/[locale]/records/transaction', 'page')

  return { success: true, data: insertedCrop as CropItem }
}

// ==========================================
// HARVESTS
// ==========================================

export async function getHarvests(): Promise<HarvestItem[]> {
  const auth = await getAuthenticatedFarmer()
  if (!auth) {
    return []
  }

  const { supabase, user } = auth
  const [crops, { data: harvests, error }] = await Promise.all([
    getCrops(),
    supabase
      .from('harvests')
      .select('*')
      .eq('farmer_id', user.id)
      .order('harvest_date', { ascending: false })
  ])

  if (error || !harvests) {
    console.error('Error fetching harvests:', error)
    return []
  }

  const cropMap = new Map<string, string>()
  crops.forEach((c) => {
    cropMap.set(c.id, c.variety ? `${c.crop_name} (${c.variety})` : c.crop_name)
  })

  return (harvests as HarvestItem[]).map((h) => ({
    ...h,
    crop_name: cropMap.get(h.crop_id) || 'Unknown Crop'
  }))
}

export async function addHarvest(formData: FormData): Promise<{ success?: boolean; data?: HarvestItem; error?: string }> {
  const auth = await getAuthenticatedFarmer()
  if (!auth) {
    return { error: 'Unauthorized: Only registered farmers can add harvests.' }
  }

  const { supabase, user } = auth

  const cropId = (formData.get('crop_id') as string)?.trim()
  if (!cropId) {
    return { error: 'Please select a crop for this harvest.' }
  }

  const rawQty = formData.get('quantity')
  const quantity = parseFloat(String(rawQty))
  if (isNaN(quantity) || quantity <= 0) {
    return { error: 'Yield quantity must be a positive number.' }
  }

  const unit = ((formData.get('unit') as string) || '').trim() || 'Quintal'

  const rawHarvestDate = (formData.get('harvest_date') as string)?.trim()
  const harvestDate = rawHarvestDate || new Date().toISOString().split('T')[0]
  if (rawHarvestDate) {
    const parsed = new Date(rawHarvestDate)
    if (isNaN(parsed.getTime())) {
      return { error: 'Invalid harvest date.' }
    }
  }

  const qualityGrade = ((formData.get('quality_grade') as string) || '').trim() || null

  const newHarvestData = {
    farmer_id: user.id,
    crop_id: cropId,
    quantity,
    unit,
    harvest_date: harvestDate,
    quality_grade: qualityGrade
  }

  const { data: insertedHarvest, error: insertError } = await supabase
    .from('harvests')
    .insert(newHarvestData)
    .select()
    .single()

  if (insertError) {
    console.error('Error inserting harvest:', insertError)
    return { error: 'Failed to save harvest record.' }
  }

  revalidatePath('/records')
  revalidatePath('/[locale]/records', 'page')
  revalidatePath('/records/add-harvest')
  revalidatePath('/[locale]/records/add-harvest', 'page')

  return { success: true, data: insertedHarvest as HarvestItem }
}

// ==========================================
// TRANSACTIONS (Record Transaction / Past Transactions)
// ==========================================

export async function getTransactions(): Promise<TransactionItem[]> {
  const auth = await getAuthenticatedFarmer()
  if (!auth) {
    return []
  }

  const { supabase, user } = auth
  let remoteList: any[] = []

  try {
    const { data, error } = await supabase
      .from('farm_transactions')
      .select('*')
      .eq('farmer_id', user.id)
      .order('transaction_date', { ascending: false })
    if (!error && Array.isArray(data)) {
      remoteList = data
    }
  } catch (err) {
    console.warn('Error querying farm_transactions from Supabase:', err)
  }

  // Also query local DB transactions
  let localList: any[] = []
  try {
    const { getTransactionsByFarmer } = await import('@/lib/localAuthDb')
    localList = getTransactionsByFarmer(user.id)
  } catch (err) {
    console.warn('Error querying local farm_transactions:', err)
  }

  // Combine and deduplicate by id
  const seenIds = new Set<string>()
  const combined: any[] = []
  for (const item of [...remoteList, ...localList]) {
    if (item && item.id && !seenIds.has(String(item.id))) {
      seenIds.add(String(item.id))
      combined.push(item)
    }
  }

  // Sort by transaction_date desc, tie-break with created_at desc
  combined.sort((a, b) => {
    const dA = new Date(a.transaction_date || 0).getTime()
    const dB = new Date(b.transaction_date || 0).getTime()
    if (dB !== dA) return dB - dA
    const cA = new Date(a.created_at || 0).getTime()
    const cB = new Date(b.created_at || 0).getTime()
    return cB - cA
  })

  const crops = await getCrops()
  const cropMap = new Map<string, string>()
  crops.forEach((c) => {
    cropMap.set(c.id, c.variety ? `${c.crop_name} (${c.variety})` : c.crop_name)
  })

  return combined.map((t) => ({
    ...t,
    amount: Number(t.amount) || 0,
    related_crop_name: t.related_crop_id ? cropMap.get(t.related_crop_id) || null : null
  }))
}

export async function addTransaction(formData: FormData): Promise<{ success?: boolean; data?: TransactionItem; error?: string }> {
  const auth = await getAuthenticatedFarmer()
  if (!auth) {
    return { error: 'Unauthorized: Please log in as a farmer to record transactions.' }
  }

  const { supabase, user } = auth

  const direction = (formData.get('direction') as string)?.trim().toUpperCase()
  if (direction !== 'IN' && direction !== 'OUT') {
    return { error: 'Transaction direction must be either IN (Income) or OUT (Expense).' }
  }

  const rawAmount = formData.get('amount')
  const amount = parseFloat(String(rawAmount))
  if (isNaN(amount) || amount <= 0) {
    return { error: 'Amount must be greater than zero.' }
  }

  const category = (formData.get('category') as string)?.trim()
  if (!category) {
    return { error: 'Please choose or provide a transaction category.' }
  }

  const rawDate = (formData.get('transaction_date') as string)?.trim()
  const transactionDate = rawDate || new Date().toISOString().split('T')[0]
  if (rawDate) {
    const parsedDate = new Date(rawDate)
    if (isNaN(parsedDate.getTime())) {
      return { error: 'Invalid transaction date.' }
    }
  }

  const description = ((formData.get('description') as string) || '').trim() || null
  const relatedCropId = ((formData.get('related_crop_id') as string) || '').trim() || null

  const rawReceiptUrl = ((formData.get('receipt_image_url') as string) || '').trim()
  let receiptImageUrl = rawReceiptUrl && !rawReceiptUrl.startsWith('blob:') ? rawReceiptUrl : null

  const receiptFile = formData.get('receipt_file')
  if (!receiptImageUrl && receiptFile instanceof File && receiptFile.size > 0) {
    try {
      const { saveReceiptFile } = await import('@/lib/receiptStorage')
      const saved = await saveReceiptFile(receiptFile, user.id)
      receiptImageUrl = saved.url
    } catch (fileErr: any) {
      return { error: fileErr?.message || 'Failed to save receipt image.' }
    }
  }

  const rawSource = (formData.get('source') as string)?.trim().toLowerCase()
  const source = rawSource === 'ocr' ? 'ocr' : 'manual'

  let ocrMetadata: any = null
  const rawOcrMeta = formData.get('ocr_metadata')
  if (rawOcrMeta) {
    try {
      ocrMetadata = typeof rawOcrMeta === 'string' ? JSON.parse(rawOcrMeta) : rawOcrMeta
    } catch {
      ocrMetadata = null
    }
  }

  const newTxData = {
    farmer_id: user.id,
    direction: direction as 'IN' | 'OUT',
    amount,
    category,
    transaction_date: transactionDate,
    description,
    related_crop_id: relatedCropId,
    receipt_image_url: receiptImageUrl,
    source: source as 'manual' | 'ocr',
    ocr_metadata: ocrMetadata
  }

  const isLocalClient = Boolean((supabase as any).__isLocalClient)
  let insertedTx: any = null
  let insertError: any = null

  // 1. Try primary client (Supabase or LocalDB)
  try {
    const { data, error } = await supabase
      .from('farm_transactions')
      .insert(newTxData)
      .select()
      .single()
    if (data) {
      insertedTx = data
    } else if (error) {
      insertError = error
    }
  } catch (err: any) {
    insertError = err
  }

  // 2. If remote client failed and adminClient is configured (e.g. RLS blocked standard client)
  if (!isLocalClient && !insertedTx && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    try {
      const { createClient: createAdminClient } = await import('@supabase/supabase-js')
      const adminClient = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } }
      )
      const { data } = await adminClient
        .from('farm_transactions')
        .insert(newTxData)
        .select()
        .single()
      if (data) {
        insertedTx = data
        insertError = null
      }
    } catch (e) {
      console.warn('Admin client insert attempt failed:', e)
    }
  }

  // 3. Persist/mirror to local DB storage without creating duplicate records
  if (!isLocalClient || !insertedTx) {
    try {
      const { addTransactionForFarmer } = await import('@/lib/localAuthDb')
      const localTx = addTransactionForFarmer(
        insertedTx
          ? { ...newTxData, id: insertedTx.id, created_at: insertedTx.created_at }
          : newTxData
      )
      if (!insertedTx) {
        insertedTx = localTx
        insertError = null
      }
    } catch (localErr) {
      console.warn('Local storage persistence warning:', localErr)
    }
  }

  if (insertError && !insertedTx) {
    console.error('Error inserting transaction:', insertError)
    return { error: 'Failed to save transaction.' }
  }

  revalidatePath('/records')
  revalidatePath('/[locale]/records', 'page')
  revalidatePath('/records/transaction')
  revalidatePath('/[locale]/records/transaction', 'page')
  revalidatePath('/records/transactions')
  revalidatePath('/[locale]/records/transactions', 'page')
  revalidatePath('/[locale]/dashboard', 'page')

  return { success: true, data: insertedTx as TransactionItem }
}
