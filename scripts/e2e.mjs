// Editor flows on a throwaway page (created through the API, deleted at the end), so no real page is touched:
//   1. drag a Heading from the Blocks panel into the empty 2nd column of a Row
//   2. undo / redo (Ctrl+Z, Ctrl+Shift+Z)
//   3. publish, then the public API and the storefront show the Heading
//   4. undo again, restore the published version from History: the Heading comes back
//   5. right-click a text on the canvas -> size menu sets / resets that field's size; the size box beside the field too
//   6. Page score tab: "Open SEO settings" focuses the SEO title; the page text size; "AI feedback" (skip with AI=0)
//   7. on a 2nd throwaway page, the plain-user fields: link picker (+ bad-link warning), "Choose…" sample photo,
//      date-time picker, emoji grid; a dropped FAQ starts in Vietnamese
//   8. language: the editor and the AI assistant suggestions switch to English
//   9. Pages tab: "Use as new page" on a finished AI job makes a separate page, home untouched (skipped if the store has none)
// Each step checks the draft the backend saved (autosave runs 2 s after an edit).
// Needs the local stack (backend, admin and storefront dev servers) and Chrome; uses playwright-core.
//   npm run test:e2e
// Env: ADMIN (http://localhost:5198), API (http://localhost:3996), STOREFRONT (http://<STORE_SLUG>.localhost:5175),
//      EMAIL, PASSWORD, STORE_SLUG, CHROME, SHOT (screenshot path on failure), SLOW (wait multiplier)
import { chromium } from 'playwright-core'

const env = (k, d) => process.env[k] || d
// SLOW=2 doubles every fixed wait (a remote DB such as Supabase answers slower than the local one)
const SLOW = Number(env('SLOW', '1'))
const wait = (pg, ms) => pg.waitForTimeout(ms * SLOW)
const ADMIN = env('ADMIN', 'http://localhost:5198')
const API = env('API', 'http://localhost:3996')
const SHOP = env('STORE_SLUG', 'ui24413')
const STOREFRONT = env('STOREFRONT', `http://${SHOP}.localhost:5175`)

let token = ''
const call = async (path, init = {}) => {
  const r = await fetch(API + path, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${r.status} ${await r.text()}`)
  return r.json()
}
const login = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email: env('EMAIL', 'ui-24413@x.com'), password: env('PASSWORD', 'password123') }) })
token = login.token
const slug = `thu-e2e-${Date.now()}`
const row = { type: 'Row', props: { id: 'Row-e2e', columns: 2, ratio: 'equal', valign: 'top', mobileColumns: 1, mobileOrder: 'normal', c1: [{ type: 'Heading', props: { id: 'Heading-left', text: 'Cột trái', size: 'large', align: 'left' } }], c2: [], c3: [], c4: [] } }
const page = await call(`/stores/${SHOP}/pages`, { method: 'POST', body: JSON.stringify({ title: 'Thử e2e', slug, data: { root: { props: {} }, content: [row] } }) })
const blocks = [
  { type: 'Hero', props: { id: 'Hero-e2e', title: 'Thử', subtitle: '', buttonLabel: 'Mua', buttonLink: '', imageUrl: '', modelUrl: '', height: 'medium', align: 'center', position: 'middle', contentWidth: 'medium', overlay: '', textColor: '' } },
  { type: 'Countdown', props: { id: 'Countdown-e2e', title: 'Hết hạn sau', text: '', endsAt: '2026-12-31 23:59', buttonLabel: '', buttonLink: '' } },
  { type: 'Features', props: { id: 'Features-e2e', title: 'Vì sao', items: [{ icon: '✨', title: 'Một', text: '' }], columns: 3 } },
]
const page2 = await call(`/stores/${SHOP}/pages`, { method: 'POST', body: JSON.stringify({ title: 'Thử e2e 2', slug: `${slug}-2`, data: { root: { props: {} }, content: blocks } }) })
const cleanup = [page.id, page2.id]

const b = await chromium.launch({ executablePath: env('CHROME', '/usr/bin/google-chrome') })
const fails = []
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what) }
// column 2 of the saved draft (or of a published version), as block types
const col2 = (data) => (data?.content?.[0]?.props?.c2 ?? []).map((x) => x.type).join(',')
const draft = async () => (await call(`/stores/${SHOP}/pages/${page.id}`)).draft
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  let answer = '' // what a window.prompt() gets
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? answer : undefined))
  await p.goto(ADMIN)
  await p.evaluate(([t, s, u]) => {
    localStorage.setItem('hula.token', t); localStorage.setItem('hula.storeSlug', s); localStorage.setItem('hula.user', JSON.stringify(u))
    localStorage.setItem('hula.admin.lang', 'vi'); localStorage.setItem('hula.builder.guideSeen', '1')
  }, [token, SHOP, login.user])
  // a hash change alone does not reload the app, which reads the token on load
  await p.goto(`${ADMIN}/#/pages/${page.id}`); await p.reload()
  const f = p.frameLocator('iframe').first()
  const col = f.locator('.sec-col').nth(1)
  await col.waitFor({ state: 'attached', timeout: 20000 })
  await p.locator('.block-tile').first().waitFor({ timeout: 20000 })
  await wait(p, 1500)
  const saved = async () => { await wait(p, 3500); return draft() }

  // 1. a real pointer drag in small steps (Puck uses dnd-kit's pointer sensor, a single jump is not a drag)
  const from = await p.locator('.block-tile', { hasText: 'Tiêu đề' }).first().boundingBox()
  const to = await col.boundingBox()
  await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await p.mouse.down()
  await p.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2, { steps: 5 })
  await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 25 })
  await wait(p, 300)
  await p.mouse.up()
  let d = await saved()
  check(col2(d) === 'Heading' && d.content.length === 1 && d.content[0].props.c1.length === 1, `drag: Heading lands in column 2 only (column 2: [${col2(d)}])`)
  check((await col.locator('h2, h3, h4').count()) === 1, 'drag: the canvas shows it')
  const heading = String(d.content[0].props.c2[0]?.props?.text ?? '')

  // 2. undo / redo, with the focus outside any text field
  await p.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
  await p.keyboard.press('Control+z')
  d = await saved()
  check(col2(d) === '', `undo: column 2 is empty again (column 2: [${col2(d)}])`)
  await p.keyboard.press('Control+Shift+z')
  d = await saved()
  check(col2(d) === 'Heading', `redo: the Heading is back (column 2: [${col2(d)}])`)

  // 3. publish -> public API and the storefront
  await p.locator('.publish-btn').click()
  let site = null // published once the public API serves it
  for (let i = 0; i < 30 && !site; i++) { await p.waitForTimeout(500); site = await call(`/stores/${SHOP}/site/${slug}`).catch(() => null) }
  check(col2(site.data) === 'Heading', 'publish: the public API serves the Heading')
  const s = await b.newPage({ viewport: { width: 1280, height: 800 } })
  await s.goto(`${STOREFRONT}/#/pages/${slug}`)
  const shown = await s.locator('.sec-col').nth(1).locator('h2, h3, h4').first().textContent({ timeout: 15000 }).catch(() => '')
  check(!!heading && shown === heading, `publish: the storefront shows "${shown}" in column 2`)
  await s.close()

  // 4. undo (draft without the Heading), then restore v1 from History
  await p.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
  await p.keyboard.press('Control+z')
  d = await saved()
  check(col2(d) === '', 'restore: after undo the draft has no Heading')
  const v1 = await p.locator('.history-select option').nth(1).getAttribute('value')
  await p.locator('.history-select').selectOption(v1)
  await wait(p, 2500)
  d = await draft()
  check(col2(d) === 'Heading', `restore: the draft has the published Heading again (column 2: [${col2(d)}])`)
  check((await f.locator('.sec-col').nth(1).locator('h2, h3, h4').count()) === 1, 'restore: the canvas shows it')

  // 5. font size of one text field: right-click menu on the canvas, then the size box in the fields panel
  const left = () => f.locator('[data-field="text"]', { hasText: 'Cột trái' }).first()
  const leftSize = async () => (await draft()).content[0].props.c1[0].props.fontSizes?.text
  await left().click({ button: 'right' })
  await p.locator('.text-menu').waitFor({ timeout: 5000 })
  await p.locator('.text-menu-sizes button', { hasText: /^32$/ }).click()
  await wait(p, 3500)
  check((await leftSize()) === '32', `right-click: the draft has size 32 for the text (${await leftSize()})`)
  const px = await left().evaluate((el) => getComputedStyle(el).fontSize).catch(() => '')
  check(px === '32px', `right-click: the canvas shows it at ${px}`)
  await left().click({ button: 'right' })
  await p.locator('.text-menu-reset').click()
  await wait(p, 3500)
  check((await leftSize()) === undefined, 'right-click: "Default size" removes it')
  await left().click()
  await p.locator('select.field-size:visible').first().selectOption('20')
  await wait(p, 3500)
  check((await leftSize()) === '20', `size box: the draft has size 20 (${await leftSize()})`)

  // 6. Page score tab
  await p.locator('[class*="_NavItem_"] >> text=Chấm điểm').click()
  await p.locator('.page-review-score').waitFor({ timeout: 5000 })
  await p.locator('.page-review-actions button', { hasText: 'Mở phần SEO' }).click()
  await wait(p, 1000)
  check((await p.evaluate(() => document.activeElement?.getAttribute('name'))) === 'seoTitle', 'score: "Open SEO settings" focuses the SEO title')
  // Puck's select has no name: find it by its title, options are JSON values
  await p.locator('select[title="Cỡ chữ (16 = bình thường)"]:visible').first().selectOption({ label: '20' })
  await wait(p, 3500)
  d = await draft()
  const zoom = await f.locator('.sec-page').first().evaluate((el) => el.style.getPropertyValue('--sec-tx')).catch(() => '')
  check(d.root?.props?.textSize === '20' && Number(zoom) === 1.25, `page text size: 20 saved, canvas --sec-tx ${zoom}`)
  if (env('AI', '1') !== '0') {
    await p.locator('.page-review-actions button', { hasText: 'AI nhận xét' }).click()
    const got = await p.locator('.page-review-sub').waitFor({ timeout: 120000 }).then(() => true, () => false)
    const tips = await p.locator('.page-review ul').nth(1).locator('li').count().catch(() => 0)
    check(got, `AI feedback: answered (${tips} tips)`)
  }

  // 7. the fields a plain user edits without typing code
  await p.goto(`${ADMIN}/#/pages/${page2.id}`); await p.reload()
  const block = (id) => f.locator(`[data-puck-component="${id}"]`).first()
  await block('Hero-e2e').waitFor({ state: 'attached', timeout: 20000 })
  await wait(p, 1500)
  const prop = async (id, key) => (await draft2()).content.find((x) => x.props.id === id)?.props?.[key]
  const draft2 = async () => (await call(`/stores/${SHOP}/pages/${page2.id}`)).draft
  // click the block away from the "Change image" chip in its corner
  const select = async (id) => { await block(id).click({ position: { x: 300, y: 40 } }); await wait(p, 500) }
  await select('Hero-e2e')
  const link = p.locator('.puck-link-field:visible').first()
  await link.locator('select').selectOption('#/collections/all')
  await wait(p, 3500)
  check((await prop('Hero-e2e', 'buttonLink')) === '#/collections/all', `link picker: the draft links to ${await prop('Hero-e2e', 'buttonLink')}`)
  await link.locator('input').fill('javascript:alert(1)')
  check(await link.locator('.field-error').isVisible(), 'link picker: a javascript: link shows the warning')
  await link.locator('input').fill('https://example.com')
  check(!(await link.locator('.field-error').isVisible()), 'link picker: an https:// link clears it')
  await p.locator('.puck-image-field:visible button', { hasText: 'Chọn…' }).first().click()
  const grid = p.locator('dialog.quick-product[open] .image-picker-grid').last()
  await grid.locator('button').first().click()
  await wait(p, 3500)
  const img = String(await prop('Hero-e2e', 'imageUrl'))
  check(img.startsWith('https://'), `"Choose…": the sample photo is saved (${img.slice(0, 50)})`)
  await select('Countdown-e2e')
  await p.locator('input[type="datetime-local"]:visible').first().fill('2027-01-02T10:30')
  await wait(p, 3500)
  check((await prop('Countdown-e2e', 'endsAt')) === '2027-01-02 10:30', `date-time picker: saved as ${await prop('Countdown-e2e', 'endsAt')}`)
  await select('Features-e2e')
  // open the first list row, then its emoji grid
  await p.locator('[class*="_ArrayFieldItem-summary"]:visible', { hasText: 'Một' }).first().click()
  await p.locator('.puck-icon-field:visible .icon-grid button', { hasText: '⭐' }).first().click()
  await wait(p, 3500)
  check((await prop('Features-e2e', 'items'))?.[0]?.icon === '⭐', `emoji grid: icon saved (${(await prop('Features-e2e', 'items'))?.[0]?.icon})`)
  // drop a FAQ on the bottom edge of the last block (frame boxes are in page coordinates): its starter text is in the admin language
  const tileEl = p.locator('.block-tile', { hasText: 'Câu hỏi thường gặp' }).first()
  await tileEl.scrollIntoViewIfNeeded()
  const tile = await tileEl.boundingBox()
  const last = await block('Features-e2e').boundingBox()
  await p.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2)
  await p.mouse.down()
  await p.mouse.move(tile.x + tile.width / 2 + 10, tile.y + tile.height / 2, { steps: 5 })
  await p.mouse.move(last.x + last.width / 2, last.y + last.height - 10, { steps: 25 })
  await wait(p, 300)
  await p.mouse.up()
  await wait(p, 3500)
  const faq = (await draft2()).content.find((x) => x.type === 'FAQ')
  check(faq?.props?.title === 'Câu hỏi thường gặp', `starter text: a dropped FAQ is titled "${faq?.props?.title}"`)

  // 8. English: block names and the AI assistant suggestions follow the language
  await p.evaluate(() => localStorage.setItem('hula.admin.lang', 'en'))
  await p.reload()
  await block('Hero-e2e').waitFor({ state: 'attached', timeout: 20000 })
  check((await p.locator('.block-tile', { hasText: 'Hero banner' }).count()) > 0, 'English: the Blocks panel says "Hero banner"')
  await p.locator('[class*="_NavItem_"] >> text=AI assistant').click()
  await wait(p, 800)
  check((await p.getByRole('button', { name: 'Add an FAQ section' }).count()) > 0, 'English: the AI assistant suggests "Add an FAQ section"')
  await p.evaluate(() => localStorage.setItem('hula.admin.lang', 'vi'))

  // 9. "Use as new page" from the Pages tab
  const jobs = await call(`/stores/${SHOP}/ai/pages`)
  if (!jobs.some((j) => j.status === 'SUCCEEDED')) console.log('skip "Use as new page": the store has no finished AI job')
  else {
    const before = await call(`/stores/${SHOP}/pages`)
    const home = before.find((x) => x.slug === 'home')
    answer = `Thử e2e AI ${Date.now()}`
    await p.reload()
    await p.getByRole('button', { name: 'Trang', exact: true }).first().click()
    await p.locator('button:visible', { hasText: 'Tạo trang mới' }).first().click()
    await wait(p, 3000)
    const after = await call(`/stores/${SHOP}/pages`)
    const made = after.find((x) => x.title === answer)
    if (made) cleanup.push(made.id)
    const homeNow = after.find((x) => x.slug === 'home')
    check(!!made && made.slug !== 'home', `"Use as new page": page "${made?.slug}" made`)
    check(JSON.stringify(homeNow?.draft ?? null) === JSON.stringify(home?.draft ?? null), '"Use as new page": the home page draft is unchanged')
  }
} catch (e) {
  // SHOT=/path/x.png: screenshot of the admin page where it failed
  if (process.env.SHOT) await b.contexts()[0]?.pages()[0]?.screenshot({ path: process.env.SHOT }).catch(() => undefined)
  fails.push(e.message)
  console.error(e.message)
} finally {
  await b.close()
  for (const id of cleanup) await call(`/stores/${SHOP}/pages/${id}`, { method: 'DELETE' }).catch((e) => console.error(e.message))
}
if (fails.length) { console.error(`FAIL (${fails.length})`); process.exit(1) }
console.log('OK')
