import { createClient } from 'jsr:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { isPublicDemoWorkspace } from '../_shared/demo-guard.ts'
import { createInvitationHandler } from './handler.ts'

const url = Deno.env.get('SUPABASE_URL')!
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const authOptions = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, serviceKey, authOptions)

Deno.serve(createInvitationHandler({
  headers: corsHeaders,
  async caller(token) {
    const client = createClient(url, anonKey, authOptions)
    const { data: { user }, error } = await client.auth.getUser(token)
    if (error || !user) return null
    const { data, error: profileError } = await admin.from('profiles')
      .select('id, org_id, role, status').eq('id', user.id).single()
    if (profileError) throw profileError
    return data
  },
  isDemo: orgId => isPublicDemoWorkspace(admin, orgId),
  async recipient(email) {
    const { data, error } = await admin.from('profiles')
      .select('id, org_id, role, status, profile_completed_at').eq('email', email).maybeSingle()
    if (error) throw error
    return data
  },
  async authUser(id) {
    const { data, error } = await admin.auth.admin.getUserById(id)
    if (error) throw error
    return data.user
  },
  async invite(email, redirectTo, orgId, callerId) {
    const { error } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo, data: { org_id: orgId, invited_by: callerId, account_type: 'panelist' },
    })
    if (error) throw error
  },
  async remind(email, redirectTo) {
    // Existing accounts only. No password reset or auth token returned to admins.
    const { error } = await createClient(url, anonKey, authOptions).auth.signInWithOtp({
      email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
    })
    if (error) throw error
  },
}))
