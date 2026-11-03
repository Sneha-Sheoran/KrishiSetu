import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { createLocalServerClient } from '@/lib/localAuthDb'

export function isSupabaseConfigured(): boolean {
  if (process.env.USE_LOCAL_DB === 'true' || process.env.NEXT_PUBLIC_USE_LOCAL_DB === 'true') {
    return false
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  return !!(
    url &&
    key &&
    url.trim() !== '' &&
    key.trim() !== '' &&
    !url.includes('placeholder') &&
    !url.includes('dummy') &&
    url.startsWith('http')
  )
}

export async function createClient(): Promise<any> {
  const cookieStore = await cookies()
  const hasLocalSession = !!cookieStore.get('krishi_session')?.value
  const hasSupabaseTokens = cookieStore.getAll().some(c => c.name.startsWith('sb-') && c.name.endsWith('-auth-token'))

  // Use local DB client if Supabase is not configured, OR if user signed in with local/demo session
  if (!isSupabaseConfigured() || (hasLocalSession && !hasSupabaseTokens)) {
    return createLocalServerClient(cookieStore)
  }

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Ignored when called from Server Component
          }
        },
      },
    }
  )
}
