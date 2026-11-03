'use server'

import { createClient, isSupabaseConfigured } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'

export async function login(formData: FormData) {
  const email = (formData.get('email') as string)?.trim()
  const password = formData.get('password') as string
  
  if (!email || !password) {
    return { error: 'Please enter both email and password.' }
  }

  const isDemoFarmer = email.toLowerCase() === 'farmer@krishisetu.com'
  const isDemoBuyer = email.toLowerCase() === 'buyer@krishisetu.com'
  const isDemoAdmin = email.toLowerCase() === 'admin@krishisetu.com'
  const isDemoAccount = isDemoFarmer || isDemoBuyer || isDemoAdmin

  const supabase = await createClient()

  let authError: string | null = null

  try {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      authError = error.message
    }
  } catch (err: any) {
    if (err?.message === 'NEXT_REDIRECT' || err?.digest?.startsWith('NEXT_REDIRECT')) {
      throw err
    }
    authError = err?.message || 'Login request failed.'
  }

  // Handle Demo Accounts when Supabase rejects credentials (user not in Supabase yet)
  if (isDemoAccount && authError) {
    console.log(`Demo account login for ${email}: auto-provisioning...`)
    let adminClient: any = null
    if (
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
    ) {
      try {
        const { createClient: createAdminClient } = await import('@supabase/supabase-js')
        adminClient = createAdminClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          { auth: { autoRefreshToken: false, persistSession: false } }
        )
      } catch (e) {
        console.warn('Could not initialize admin Supabase client for demo provision', e)
      }
    }

    if (adminClient) {
      try {
        const role = isDemoBuyer ? 'BUYER' : isDemoFarmer ? 'FARMER' : 'ADMIN'
        const name = isDemoBuyer ? 'Priya Sharma (AgroCorp)' : isDemoFarmer ? 'Ramesh Patel' : 'KrishiSetu Admin'
        const phone = isDemoBuyer ? '9876543211' : isDemoFarmer ? '9876543210' : '9876543212'

        // Create or update demo user in Supabase
        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email,
          password: 'password123',
          email_confirm: true,
          user_metadata: { role, full_name: name, name, phone }
        })

        const userId = created?.user?.id
        if (userId) {
          await adminClient.from('users').upsert({
            id: userId,
            email,
            role,
            name,
            phone
          })

          if (isDemoFarmer) {
            await adminClient.from('farms').upsert({
              farmer_id: userId,
              farm_name: 'Green Valley Farm',
              area: 5.0,
              area_unit: 'Acres',
              state: 'Maharashtra',
              district: 'Pune',
              village: 'Khed',
              soil_type: 'Black Soil (Regur)',
              soil_ph: 6.8,
              irrigation_type: 'Drip'
            })
          }
        } else if (createErr?.message?.toLowerCase().includes('already')) {
          // If already exists, reset password to standard demo password
          const { data: userList } = await adminClient.auth.admin.listUsers()
          const existing = userList?.users?.find((u: any) => u.email?.toLowerCase() === email.toLowerCase())
          if (existing) {
            await adminClient.auth.admin.updateUserById(existing.id, {
              password: 'password123',
              email_confirm: true
            })
          }
        }

        // Now retry login
        const retryResult = await supabase.auth.signInWithPassword({ email, password: 'password123' })
        if (!retryResult.error) {
          if (isDemoBuyer) redirect('/buyer')
          redirect('/dashboard')
        }
      } catch (provErr: any) {
        if (provErr?.message === 'NEXT_REDIRECT' || provErr?.digest?.startsWith('NEXT_REDIRECT')) {
          throw provErr
        }
        console.warn('Demo auto-provision in Supabase failed, falling back to local demo DB:', provErr)
      }
    }

    // Fallback: log in using local DB demo account
    const cookieStore = await (await import('next/headers')).cookies()
    const { createLocalServerClient } = await import('@/lib/localAuthDb')
    const localClient = createLocalServerClient(cookieStore)
    const localResult = await localClient.auth.signInWithPassword({ email, password })
    if (!localResult.error) {
      if (isDemoBuyer) redirect('/buyer')
      redirect('/dashboard')
    }
  }

  // If remote Supabase fails due to fetch failure or network error, fall back to local DB
  if (
    authError &&
    (authError.toLowerCase().includes('fetch failed') ||
      authError.toLowerCase().includes('network') ||
      authError.toLowerCase().includes('timeout') ||
      authError.toLowerCase().includes('connect'))
  ) {
    console.warn('Supabase sign-in failed with network error, falling back to local DB...')
    const cookieStore = await (await import('next/headers')).cookies()
    const { createLocalServerClient } = await import('@/lib/localAuthDb')
    const localClient = createLocalServerClient(cookieStore)
    const localResult = await localClient.auth.signInWithPassword({ email, password })
    if (localResult.error) {
      return { error: localResult.error.message }
    }
    const { data: profile } = await localClient
      .from('users')
      .select('role')
      .eq('id', localResult.data.user.id)
      .single()

    if (profile?.role === 'BUYER') {
      redirect('/buyer')
    }
    redirect('/dashboard')
  }

  if (authError) {
    return { error: authError }
  }

  // Check role and redirect appropriately
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profile?.role === 'BUYER') {
      redirect('/buyer')
    }
  }

  redirect('/dashboard')
}

export async function register(formData: FormData) {
  const email = (formData.get('email') as string)?.trim()
  const password = formData.get('password') as string
  const role = (formData.get('role') as string) || 'FARMER'
  const name = formData.get('name') as string
  const phone = formData.get('phone') as string

  if (!email || !password) {
    return { error: 'Please fill in all required fields.' }
  }

  const supabase = await createClient()

  let userToInsert: any = null
  let authError: any = null
  
  let adminClient: any = null
  if (
    isSupabaseConfigured() &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
  ) {
    try {
      const { createClient: createAdminClient } = await import('@supabase/supabase-js')
      adminClient = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } }
      )
    } catch (e) {
      console.warn('Could not initialize admin Supabase client', e)
    }
  }

  // 1. Try to use Admin API if service role key is available
  if (adminClient) {
    try {
      const { data, error } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { role, full_name: name, name, phone }
      })
      
      authError = error
      userToInsert = data?.user
      
      if (!error) {
        await supabase.auth.signInWithPassword({ email, password })
      }
    } catch (err: any) {
      authError = err
    }
  } else {
    // 2. Fallback to normal signup (works with local client or Supabase client)
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            role,
            full_name: name,
            name,
            phone,
          }
        }
      })
      authError = error
      userToInsert = data?.user

      if (!authError && email && password) {
        const signinRes = await supabase.auth.signInWithPassword({ email, password })
        if (signinRes.error) {
          // If email confirmation is required by Supabase
          if (signinRes.error.message.toLowerCase().includes('confirm')) {
            return { error: 'Account created! Please check your email to confirm your account before logging in.' }
          }
        }
      }
    } catch (err: any) {
      authError = err
    }
  }

  // If remote Supabase fails due to fetch failure/network error, fall back to local DB
  const errMsg = authError?.message || (typeof authError === 'string' ? authError : '')
  if (
    authError &&
    (errMsg.toLowerCase().includes('fetch failed') ||
      errMsg.toLowerCase().includes('network') ||
      (authError as any).__isAuthError)
  ) {
    console.warn('Supabase registration failed with network error, falling back to local DB...')
    const cookieStore = await (await import('next/headers')).cookies()
    const { createLocalServerClient } = await import('@/lib/localAuthDb')
    const localClient = createLocalServerClient(cookieStore)
    const localResult = await localClient.auth.signUp({
      email,
      password,
      options: { data: { role, full_name: name, name, phone } }
    })
    if (localResult.error) {
      return { error: localResult.error.message }
    }
    if (role === 'BUYER') {
      redirect('/buyer')
    }
    redirect('/dashboard')
  }

  if (authError) {
    return { error: errMsg || 'Registration failed' }
  }

  // Insert into public.users
  if (userToInsert) {
    const dbClient = adminClient ? adminClient : supabase
    try {
      await dbClient.from('users').upsert({
        id: userToInsert.id,
        role: role,
        name: name,
        phone: phone,
        email: email,
      })
    } catch (insertError) {
      console.error('Error creating user profile in table:', insertError)
    }
  }

  if (role === 'BUYER') {
    redirect('/buyer')
  }

  redirect('/dashboard')
}

export async function logout() {
  const cookieStore = await (await import('next/headers')).cookies()
  cookieStore.delete('krishi_session')
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}
