import process from 'node:process'
import console from 'node:console'
import { Blob } from 'node:buffer'
import { createServer } from 'vite'
import { chromium, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'
// Run locally against a private packet. No real accounts, storage or API calls.
if (!process.argv[2]) throw new Error('Pass the path to the private screening packet.')
const file = resolve(process.argv[2])
const packet = JSON.parse(readFileSync(file, 'utf8'))
let handler,
  bucket = false,
  eligible = true
const map = new Map()
const time = '2099-01-01'
const profiles = ['admin', 'member', 'other', 'outsider'].map((id) => ({
  id,
  role: id === 'admin' ? 'admin' : 'panelist',
  status: 'active',
  org_id: id === 'outsider' ? 'b' : 'a',
  profile_completed_at: time,
  eligibility_completed_at: time,
  consent_accepted_at: time,
}))
const data = {
  profiles,
  workspace_settings: [{ org_id: 'a', demo_mode_enabled: false, require_panelist_consent: true }],
  panelist_eligibility_profiles: profiles.map((p) => ({
    panelist_id: p.id,
    org_id: p.org_id,
    declaration_expires_at: time,
    health_consent_at: time,
    adult_confirmed_at: time,
  })),
}
globalThis.Deno = { serve: (fn) => (handler = fn), env: { get: () => '' } }
globalThis.mockClient = {
  auth: { getUser: async (token) => ({ data: { user: profiles.find((p) => p.id === token) } }) },
  rpc: async () => ({ data: eligible }),
  from(table) {
    let rows = data[table]
    return {
      select() {
        return this
      },
      eq(col, val) {
        rows = rows.filter((row) => row[col] === val)
        return this
      },
      single() {
        return { data: rows[0] }
      },
      maybeSingle() {
        return this.single()
      },
    }
  },
  storage: {
    getBucket: () => (bucket ? { data: { public: false } } : { error: { message: 'Bucket not found' } }),
    createBucket: () => {
      bucket = true
      return {}
    },
    from: () => ({
      list: (folder, { limit }) => ({
        data: [...map.keys()]
          .filter((k) => k.startsWith(folder + '/'))
          .sort()
          .reverse()
          .slice(0, limit)
          .map((k) => ({ name: k.split('/').at(-1) })),
      }),
      download: (k) => ({ data: new Blob([map.get(k)]) }),
      upload: (k, v) => {
        if (map.has(k)) return { error: { message: 'Duplicate' } }
        map.set(k, v)
        return {}
      },
      remove: (keys) => {
        keys.forEach((k) => map.delete(k))
        return {}
      },
    }),
  },
}
const vite = await createServer({
  server: { host: '127.0.0.1', port: 5278, strictPort: true },
  plugins: [
    {
      name: 'screening-test',
      enforce: 'pre',
      configureServer(server) {
        server.middlewares.use('/test-screening.html', async (_req, res) => {
          res.setHeader('Content-Type', 'text/html')
          res.end(
            await server.transformIndexHtml(
              '/test-screening.html',
              '<div id="panel"></div><script type="module" src="/screening-test.jsx"></script>',
            ),
          )
        })
      },
      resolveId(id) {
        if (id === '/screening-test.jsx') return id
        if (id === 'jsr:@supabase/supabase-js@2') return '\0test-client'
      },
      load(id) {
        if (id === '/screening-test.jsx')
          return "import React from 'react'\nimport {createRoot} from 'react-dom/client'\nimport {MemoryRouter} from 'react-router'\nimport {QueryClient,QueryClientProvider} from '@tanstack/react-query'\nimport Admin from '/src/app/components/screening/researcher'\nimport Member from '/src/app/components/screening/participant'\nimport {PanelistDashboard} from '/src/app/components/panelist-dashboard'\nimport '/src/styles/index.css'\ncreateRoot(document.getElementById('panel')).render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{location.search==='?admin'?<Admin/>:location.search==='?inbox'?<PanelistDashboard/>:<Member/>}</MemoryRouter></QueryClientProvider>)\n"
        if (id === '\0test-client') return 'export const createClient=()=>globalThis.mockClient'
        if (id.endsWith('/lib/hooks.ts'))
          return "export const useActiveProducts=()=>({data:[]});export const useUserResponses=()=>({data:[]});export const useConceptTestsForPanelist=(id)=>{if(id)throw Error('Unexpected concept request');return {data:[{id:'hidden'},{id:'completed'}]}};export const useConceptResponses=()=>({data:[{conceptTestId:'completed'}]});export const useProducts=()=>({data:[{name:'Samples',id:'11111111-aaaa-bbbb-cccc-222222222222'}]});export const usePanelists=()=>({data:[{id:'member',name:'Tester',status:'active'}]})"
        if (id.endsWith('/contexts/auth-context.tsx'))
          return 'export const useAuth=()=>({user:{id:location.search.slice(1)}})'
        if (id.endsWith('/lib/supabase.ts'))
          return 'export const supabase={functions:{invoke:async(name,{body})=>{const res=await window.invoke(body);return res?.error?{error:new Error(res.error)}:{data:res}}}}'
      },
    },
  ],
})
await vite.listen()
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
})
try {
  await vite.ssrLoadModule('/supabase/functions/panel-screening/index.ts')
  const domain = await vite.ssrLoadModule('/supabase/functions/panel-screening/domain.ts')
  domain.validatePacket(packet)
  for (const code of Object.keys(packet.orders))
    for (let i = 2; i <= 5; i++) {
      const task = domain.taskFor(packet, code, '010', i)
      assert.deepEqual(
        task.fields.map((f) => f.id),
        packet.orders[code][i],
      )
    }
  console.log('Validated 144 serving orders')
  async function call(token, body) {
    const res = await handler(
      new globalThis.Request('http://localhost', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token },
        body: JSON.stringify(body),
      }),
    )
    const result = await res.json()
    if (token !== 'admin' && result)
      assert(!/keys|Cheese002|submissions|health_consent|userId|productIds|review/.test(JSON.stringify(result)))
    return result
  }
  async function pageFor(id, w) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } })
    page.setDefaultTimeout(5000)
    page.on('pageerror', (err) => console.log('page error', err.message))
    page.on('dialog', (d) => d.accept())
    await page.exposeFunction('invoke', (body) => call(id === 'inbox' ? 'member' : id, body))
    await page.route('**/*', (r) =>
      r.request().url().startsWith('http://127.0.0.1:5278/') ? r.continue() : r.abort(),
    )
    await page.goto('http://127.0.0.1:5278/test-screening.html?' + id)
    return page
  }
  const click = (p, name) => p.getByRole('button', { name, exact: true }).click()
  const text = (p, name) => expect(p.getByText(name).first()).toBeVisible()
  assert((await call('member', { action: 'install', packet })).error)
  const a = await pageFor('admin', 1200)
  await a.locator('input[type=file]').setInputFiles(file)
  await click(a, 'Install for this workspace')
  await a.locator('select').first().selectOption('Cheese001')
  await a.locator('select').nth(1).selectOption('member')
  await a.locator('input').fill('010')
  await click(a, 'Assign interview')
  await text(a, 'Awaiting interview')
  assert.equal(await call('outsider', { action: 'read', code: 'Cheese001' }), null)
  assert.equal(await call('other', { action: 'read', code: 'Cheese001' }), null)
  assert((await call('admin', { action: 'assign', code: 'Cheese002', userId: 'outsider', cheese: '111' })).error)
  const inbox = await pageFor('inbox', 390)
  await text(inbox, 'Your task inbox')
  await text(inbox, 'View screening')
  await expect(inbox.getByText(/Marketing Evaluations|concept tasks? left/i)).toHaveCount(0)
  await expect(inbox.locator('a[href^="/concept-survey/"]')).toHaveCount(0)
  await text(inbox, '0 completed')
  await inbox.close()
  const m = await pageFor('member', 390)
  await m.locator('input').first().fill('Test candidate')
  await click(m, 'Save draft')
  await text(m, 'Saved')
  assert((await call('member', { action: 'save', revision: 0, answers: {} })).error)
  await m.reload()
  await expect(m.locator('input').first()).toHaveValue('Test candidate')
  for (const sel of await m.locator('select').all()) await sel.selectOption({ index: 1 })
  for (const el of await m.locator('textarea').all()) await el.fill('None')
  await m.locator('input[type=email]').fill('tester@example.com')
  await m.locator('input[type=tel]').fill('0123456789')
  await m.getByLabel('None', { exact: true }).check()
  await click(m, 'Submit activity')
  for (let i = 1; i <= 6; i++) {
    console.log('Releasing step', i)
    await text(m, 'Wait for the researcher')
    await click(a, 'Refresh')
    await text(a, 'Start next activity')
    if (i > 1) await a.getByLabel('Samples', { exact: false }).first().check()
    if (i === 2) {
      eligible = false
      await click(a, 'Start next activity')
      await text(a, 'Eligibility could not be confirmed')
      eligible = true
    }
    await click(a, 'Start next activity')
    await text(a, 'of 7 submitted · open')
    await click(m, 'Check for next activity')
    if (i === 1) {
      await text(m, 'Put your device away')
      await a.locator('input').first().fill('12')
      await click(a, 'Submit activity')
      await text(a, 'of 7 submitted · waiting')
      await click(m, 'Check for next activity')
      continue
    }
    await text(m, packet.steps[i].title)
    await m.getByRole('button', { name: 'Submit activity' }).waitFor()
    const controls = await m.locator('select').all()
    assert.equal(controls.length, packet.orders.Cheese001[i]?.length ?? 0)
    for (const [j, c] of controls.entries()) await c.selectOption({ index: i === 3 || i === 4 ? j + 1 : 1 })
    for (const el of await m.locator('textarea').all()) await el.fill('Sample description')
    assert(await m.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))
    await click(m, 'Submit activity')
  }
  await text(m, 'Thank you for taking part.')
  await click(a, 'Refresh')
  await text(a, 'Researcher decision')
  await a.locator('select').last().selectOption('Reserve')
  await click(a, 'Save decision')
  await text(a, 'Recorded · Reserve')
  await m.reload()
  await text(m, 'Thank you for taking part.')
  assert(!(await m.content()).includes('Reserve'))
  const snapshot = await call('admin', { action: 'read', code: 'Cheese001' })
  assert.equal(snapshot.session.submissions.length, 7)
  assert.equal(snapshot.session.review.outcome, 'Reserve')
  const erase = { action: 'erase', confirmed: true, code: 'Cheese001', revision: snapshot.revision }
  assert((await call('member', erase)).error)
  assert((await call('admin', erase)).ok)
  assert(![...map.values()].join('').includes('tester@example.com'))
  console.log('Complete mobile + desktop, draft, 7 submissions, review, cross-org and eligibility checks passed')
} finally {
  await browser.close()
  await vite.close()
}
