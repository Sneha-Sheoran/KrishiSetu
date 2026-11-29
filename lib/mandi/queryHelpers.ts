import type { MandiFilterParams, MandiSortField, MandiSortOrder } from './types'

const VALID_SORT_FIELDS = new Set<MandiSortField>([
  'modal_price',
  'market',
  'arrival_date',
  'commodity'
])

function cleanParam(raw: string | null): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed || trimmed.toLowerCase() === 'all') return undefined
  return trimmed.slice(0, 120)
}

function cleanDateParam(raw: string | null): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined
  return trimmed
}

export function parseMandiFilterParams(searchParams: URLSearchParams): {
  params: MandiFilterParams
  forceRefresh: boolean
} {
  const sortByRaw = searchParams.get('sortBy') as MandiSortField | null
  const sortBy: MandiSortField =
    sortByRaw && VALID_SORT_FIELDS.has(sortByRaw) ? sortByRaw : 'modal_price'

  const sortOrderRaw = searchParams.get('sortOrder')?.toLowerCase()
  const sortOrder: MandiSortOrder = sortOrderRaw === 'asc' ? 'asc' : 'desc'

  const pageRaw = Number(searchParams.get('page'))
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1

  const pageSizeRaw = Number(searchParams.get('pageSize'))
  const pageSize =
    Number.isFinite(pageSizeRaw) && pageSizeRaw >= 1
      ? Math.min(50, Math.floor(pageSizeRaw))
      : 12

  const exactDate = cleanDateParam(searchParams.get('date'))
  const dateFrom = cleanDateParam(searchParams.get('dateFrom')) || exactDate
  const dateTo = cleanDateParam(searchParams.get('dateTo')) || exactDate

  return {
    params: {
      state: cleanParam(searchParams.get('state')),
      district: cleanParam(searchParams.get('district')),
      commodity: cleanParam(searchParams.get('commodity')),
      variety: cleanParam(searchParams.get('variety')),
      market: cleanParam(searchParams.get('market')),
      dateFrom,
      dateTo,
      search: cleanParam(searchParams.get('search')),
      sortBy,
      sortOrder,
      page,
      pageSize
    },
    forceRefresh: searchParams.get('refresh') === 'true'
  }
}
