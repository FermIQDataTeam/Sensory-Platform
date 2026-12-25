import { createClient } from 'jsr:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { isPublicDemoWorkspace } from '../_shared/demo-guard.ts'
import {
  advance,
  check,
  initialSession,
  participantView,
  ScreeningError,
  validatePacket,
  type Action,
  type Assignment,
  type Packet,
  type Session,
} from './domain.ts'

const bucket = 'private-panel-screening'
const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const files = service.storage.from(bucket)
const conflict = 'This record has changed. Refresh before continuing.'
const filename = (revision: number) => String(revision).padStart(12, '0') + '.json'

// Immutable object names prevent two clients silently overwriting the same revision.
// Each candidate has a separate document, so unrelated submissions do not conflict.
async function read<T>(folder: string, empty: T) {
  const { data, error } = await files.list(folder, { limit: 1, sortBy: { column: 'name', order: 'desc' } })
  if (error) throw error
  if (!data.length) return { value: empty, revision: 0 }
  const file = data[0].name
  const result = await files.download(folder + '/' + file)
  if (result.error) throw result.error
  return { value: JSON.parse(await result.data.text()) as T, revision: Number(file.split('.')[0]) }
}

async function write(folder: string, revision: number, value: unknown) {
  const path = folder + '/' + filename(revision + 1)
  const { error } = await files.upload(path, JSON.stringify(value), {
    contentType: 'application/json',
    cacheControl: '0',
    upsert: false,
  })
  if (error) {
    if (/duplicate|already exists|conflict/i.test(error.message)) throw new ScreeningError(conflict)
    throw error
  }
  if (revision) {
    const previous = await files.remove([folder + '/' + filename(revision)])
    if (previous.error) console.error('Screening document cleanup failed')
  }
}

async function run(token: string, input: Action) {
  const {
    data: { user },
    error,
  } = await service.auth.getUser(token)
  check(user && !error, 'Sign in again.')
  const { data: caller, error: callerError } = await service
    .from('profiles')
    .select('role,status,org_id')
    .eq('id', user.id)
    .single()
  check(
    !callerError && caller?.org_id && caller.status === 'active' && ['admin', 'panelist'].includes(caller.role),
    'Access denied.',
  )
  const admin = caller.role === 'admin'
  const org = caller.org_id
  const { action } = input
  check(admin || ['read', 'save', 'submit', 'stop'].includes(action), 'Researcher access required.')
  check(input.code === undefined || typeof input.code === 'string', 'Invalid code.')
  if (await isPublicDemoWorkspace(service, org)) {
    if (!admin && action === 'read') return null
    throw new ScreeningError('Screening is disabled in the public demo.')
  }
  const { data: existing, error: bucketError } = await service.storage.getBucket(bucket)
  if (!existing) {
    if (!/not found/i.test(bucketError?.message ?? '')) throw bucketError
    if (action === 'read') return admin ? { roster: {}, revision: 0 } : null
    check(admin && action === 'install', 'Screening is not configured.')
    const created = await service.storage.createBucket(bucket, {
      public: false,
      allowedMimeTypes: ['application/json'],
      fileSizeLimit: 1048576,
    })
    if (created.error) throw created.error
  } else check(!existing.public, 'Screening requires private storage.')

  const config = org + '/protocol'
  const { value: packet } = await read<Packet | null>(config, null)
  if (action === 'install') {
    check(
      admin && !packet && input.packet,
      'Only an administrator can install a new protocol in an empty workspace.',
    )
    validatePacket(input.packet)
    await write(config, 0, input.packet)
    return { ok: true }
  }
  if (!packet) {
    check(action === 'read', 'Install a screening protocol first.')
    return admin ? { roster: {}, revision: 0 } : null
  }
  const directory = org + '/assignments'
  const { value: roster, revision: rosterRevision } = await read<Record<string, Assignment>>(directory, {})
  if (action === 'assign') {
    const { code, userId, cheese } = input
    check(
      admin &&
        code &&
        typeof userId === 'string' &&
        typeof cheese === 'string' &&
        /^\d{3}$/.test(cheese) &&
        Object.hasOwn(packet.orders, code) &&
        !roster[code] &&
        !Object.values(roster).some((a) => a.userId === userId),
      'Choose an unused candidate, an unassigned panelist and a three-digit cheese code.',
    )
    const { data: target } = await service
      .from('profiles')
      .select('id')
      .eq('org_id', org)
      .eq('role', 'panelist')
      .eq('status', 'active')
      .eq('id', userId)
      .single()
    check(target, 'Choose an active panelist from this workspace.')
    await write(directory, rosterRevision, { ...roster, [code]: { userId, cheese } })
    return { ok: true }
  }

  const code = admin ? input.code : Object.keys(roster).find((id) => roster[id].userId === user.id)
  if (action === 'read' && (!code || (admin && Object.hasOwn(packet.orders, code) && !roster[code]))) {
    return admin ? { packet, roster, revision: 0 } : null
  }
  check(code && Object.hasOwn(roster, code), 'No screening assignment found.')
  const { userId, cheese } = roster[code]
  const folder = org + '/sessions/' + code
  const { value: session, revision } = await read<Session>(folder, initialSession())
  // Researchers can still review or erase records after a panelist becomes inactive.
  // A participant may always stop, even if their declaration just expired.
  if ((!admin && action !== 'stop' && ['open', 'waiting'].includes(session.status)) || action === 'release') {
    const { data: declaration, error: declarationError } = await service
      .from('panelist_eligibility_profiles')
      .select('declaration_expires_at,health_consent_at,adult_confirmed_at')
      .eq('org_id', org)
      .eq('panelist_id', userId)
      .maybeSingle()
    if (declarationError) throw declarationError
    const { data: panelist } = await service
      .from('profiles')
      .select('profile_completed_at,eligibility_completed_at,consent_accepted_at')
      .eq('org_id', org)
      .eq('id', userId)
      .eq('role', 'panelist')
      .eq('status', 'active')
      .single()
    const { data: settings, error: settingsError } = await service
      .from('workspace_settings')
      .select('require_panelist_consent')
      .eq('org_id', org)
      .maybeSingle()
    if (settingsError) throw settingsError
    check(
      panelist?.profile_completed_at &&
        panelist.eligibility_completed_at &&
        (settings?.require_panelist_consent === false || panelist.consent_accepted_at) &&
        declaration?.health_consent_at &&
        declaration.adult_confirmed_at &&
        Date.parse(declaration.declaration_expires_at) > Date.now(),
      'Complete the panelist profile, consent and current eligibility declaration first.',
    )

    if (session.step >= 2 && (action === 'release' || session.status === 'open')) {
      const productIds = action === 'release' ? input.productIds : session.releases[session.step - 1]?.productIds
      check(
        Array.isArray(productIds) &&
          productIds.length > 0 &&
          productIds.length <= 36 &&
          productIds.every((id) => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id)),
        'Select verified declarations for all samples and accompaniments.',
      )
      const callerClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: 'Bearer ' + token } },
      })
      const results = await Promise.all(
        productIds.map((id) =>
          callerClient.rpc('panelist_is_eligible_for_sample', { p_panelist_id: userId, p_product_id: id }),
        ),
      )
      check(
        results.every((r) => !r.error && r.data === true),
        'Eligibility could not be confirmed for all selected products. Stop and check with the researcher.',
      )
    }
  }
  if (action === 'read') {
    if (!admin) return participantView(packet, code, cheese, session, revision)
    return {
      packet,
      roster,
      revision,
      code,
      session: { ...session, draft: session.step === 1 ? session.draft : {} },
    }
  }
  check(revision === input.revision, conflict)
  const updated = advance(packet, code, cheese, session, input, { id: user.id, admin })
  await write(folder, revision, updated)
  if (updated.status === 'erased') {
    const previous = await files.list(folder, { limit: 1000 })
    if (previous.error) throw previous.error
    const old = previous.data.filter((f) => f.name !== filename(revision + 1)).map((f) => folder + '/' + f.name)
    if (old.length && (await files.remove(old)).error)
      throw new ScreeningError('Check storage cleanup before confirming erasure.')
  }
  return { ok: true }
}

Deno.serve(async (req) => {
  const headers = { ...corsHeaders(req.headers.get('origin')), 'Cache-Control': 'private, no-store' }
  const reply = (data: unknown, status = 200) => Response.json(data, { headers, status })
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply({ error: 'POST required' }, 405)
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return reply({ error: 'Sign in first.' }, 401)
  try {
    const body = await req.text()
    check(body.length <= 150000, 'Invalid screening request.')
    const input = JSON.parse(body)
    check(typeof input?.action === 'string', 'Invalid screening request.')
    return reply(await run(token, input))
  } catch (error) {
    if (error instanceof ScreeningError) return reply({ error: error.message }, 400)
    return reply({ error: 'Could not access the screening record. Refresh to check its status.' }, 500)
  }
})
