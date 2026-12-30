import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }))
vi.mock('jsr:@supabase/supabase-js@2', () => ({ createClient }))

let handle: (request: Request) => Promise<Response>
const reads: string[] = []
const active = { role: 'admin', status: 'active', org_id: 'one' }
let profile = active
let visible = true

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    serve: (handler: typeof handle) => { handle = handler },
    env: { get: (name: string) => {
      if (name === 'SUPABASE_SERVICE_ROLE_KEY') throw new Error('Caller scope required')
      return { SUPABASE_URL: 'https://test.invalid', SUPABASE_ANON_KEY: 'anon' }[name]
    } },
  })
  await import('../../supabase/functions/aggregate-scores/index.ts')
})
afterAll(() => vi.unstubAllGlobals())
beforeEach(() => {
  reads.length = 0
  visible = true
  profile = active
  createClient.mockReset().mockImplementation((_url, key, options) => {
    expect(key).toBe('anon')
    if (!options) return { auth: { getUser: async (token: string) => ({
      data: { user: token === 'fixture' ? { id: 'user' } : null },
    }) } }
    expect(options.global.headers.authorization).toBe('Bearer fixture')
    return { from(table: string) {
      reads.push(table)
      return { select: () => ({ eq(column: string, id: string) {
        if (table === 'profiles') {
          expect([column, id]).toEqual(['id', 'user'])
          return { single: () => ({ data: profile }) }
        }
        if (table === 'products') {
          expect([column, id]).toEqual(['id', 'sample'])
          return { maybeSingle: () => ({ data: visible ? { id } : null }) }
        }
        expect([table, column, id]).toEqual(['responses', 'product_id', 'sample'])
        return { data: [4, 6].map(overall => ({ hedonic_scores: { overall } })) }
      } }) }
    } }
  })
})

const call = (token = 'fixture') => handle(new Request('https://test.invalid', {
  method: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {},
  body: JSON.stringify({ productId: 'sample' }),
}))
it('returns permitted scores using the caller for every read', async () => {
  expect(await (await call()).json()).toMatchObject({ count: 2, hedonicMeans: { overall: 5 } })
  expect(reads).toEqual(['profiles', 'products', 'responses'])
})
it.each([{ status: 'pending' }, { status: 'inactive' }, { role: 'panelist' }, { org_id: '' }])(
  'stops an ineligible profile %j before product lookup', async patch => {
    profile = { ...active, ...patch }
    expect((await call()).status).toBe(403)
    expect(reads).toEqual(['profiles'])
  })
it('stops when RLS hides the other organization’s sample', async () => {
  visible = false
  expect((await call()).status).toBe(404)
  expect(reads).toEqual(['profiles', 'products'])
})
it.each([['', 401], ['invalid', 403]])('rejects missing or invalid identity %s', async (token, status) => {
  expect((await call(token)).status).toBe(status)
  expect(reads).toEqual([])
})
