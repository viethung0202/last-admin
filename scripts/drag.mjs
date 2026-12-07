// Drags a Heading from the Blocks panel into the empty 2nd column of a Row and checks the saved draft.
// Works on a throwaway page (created through the API, deleted at the end), so no real page is touched.
// Needs the local stack running (backend, admin dev server) and Chrome; uses playwright-core.
//   npm run test:drag
// Env: ADMIN (http://localhost:5198), API (http://localhost:3996), EMAIL, PASSWORD, STORE_SLUG, CHROME
import { chromium } from 'playwright-core'

const env = (k, d) => process.env[k] || d
const ADMIN = env('ADMIN', 'http://localhost:5198')
const API = env('API', 'http://localhost:3996')
const SHOP = env('STORE_SLUG', 'ui24413')

const call = async (path, init = {}) => {
  const r = await fetch(API + path, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${r.status} ${await r.text()}`)
  return r.json()
}
let token = ''
const login = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email: env('EMAIL', 'ui-24413@x.com'), password: env('PASSWORD', 'password123') }) })
token = login.token
const row = { type: 'Row', props: { id: 'Row-drag', columns: 2, ratio: 'equal', valign: 'top', mobileColumns: 1, mobileOrder: 'normal', c1: [{ type: 'Heading', props: { id: 'Heading-left', text: 'Cột trái', size: 'large', align: 'left' } }], c2: [], c3: [], c4: [] } }
const page = await call(`/stores/${SHOP}/pages`, { method: 'POST', body: JSON.stringify({ title: 'Thử kéo thả', slug: `thu-keo-tha-${Date.now()}`, data: { root: { props: {} }, content: [row] } }) })

const b = await chromium.launch({ executablePath: env('CHROME', '/usr/bin/google-chrome') })
let fail = ''
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await p.goto(ADMIN)
  await p.evaluate(([t, s, u]) => {
    localStorage.setItem('hula.token', t); localStorage.setItem('hula.storeSlug', s); localStorage.setItem('hula.user', JSON.stringify(u))
    localStorage.setItem('hula.admin.lang', 'vi'); localStorage.setItem('hula.builder.guideSeen', '1')
  }, [token, SHOP, login.user])
  await p.goto(`${ADMIN}/#/pages/${page.id}`); await p.reload()
  const f = p.frameLocator('iframe').first()
  const col = f.locator('.sec-col').nth(1)
  await col.waitFor({ state: 'attached', timeout: 20000 })
  await p.waitForTimeout(1500)

  // a real pointer drag in small steps (Puck uses dnd-kit's pointer sensor, a single jump is not a drag)
  const from = await p.locator('.block-tile', { hasText: 'Tiêu đề' }).first().boundingBox()
  const to = await col.boundingBox()
  await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await p.mouse.down()
  await p.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2, { steps: 5 })
  await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 25 })
  await p.waitForTimeout(300)
  await p.mouse.up()

  // autosave runs 2 s after the edit
  await p.waitForTimeout(3500)
  const draft = (await call(`/stores/${SHOP}/pages/${page.id}`)).draft
  const saved = draft.content[0]?.props ?? {}
  const types = (k) => (saved[k] ?? []).map((x) => x.type).join(',')
  console.log(`column 1: [${types('c1')}]  column 2: [${types('c2')}]  page: [${draft.content.map((x) => x.type)}]`)
  if (types('c2') !== 'Heading') fail = 'the Heading did not land in column 2'
  else if (types('c1') !== 'Heading' || draft.content.length !== 1) fail = 'something else moved'
  else if (!(await col.locator('h1, h2, h3').count())) fail = 'the canvas does not show the Heading in column 2'
} catch (e) {
  fail = e.message
} finally {
  await b.close()
  await call(`/stores/${SHOP}/pages/${page.id}`, { method: 'DELETE' })
}
if (fail) { console.error('FAIL ' + fail); process.exit(1) }
console.log('OK')
