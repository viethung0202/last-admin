// Checks the editor tour and (with --shots) retakes the screenshots of the Guide tab (public/help/*.jpg).
// Needs the local stack running (backend, admin dev server) and Chrome; uses playwright-core, no browser download.
//   node scripts/help.mjs            -> walks the 13 tour steps, fails if one highlights nothing
//   node scripts/help.mjs --shots    -> also rewrites public/help/*.jpg (OUT=dir to write elsewhere)
// Env: ADMIN (http://localhost:5198), EMAIL, PASSWORD, STORE (store name on the picker), PAGE (id of a page with
// a Row, a hero section and a Stats block, e.g. the "Mùa sen" sample page), CHROME (/usr/bin/google-chrome).
import { chromium } from 'playwright-core'

const env = (k, d) => process.env[k] || d
const ADMIN = env('ADMIN', 'http://localhost:5198')
const PAGE = env('PAGE', '')
const OUT = env('OUT', new URL('../public/help/', import.meta.url).pathname).replace(/\/?$/, '/')
if (!PAGE) throw new Error('set PAGE=<page id> (a page with a Row, a hero and a Stats block)')

const b = await chromium.launch({ executablePath: env('CHROME', '/usr/bin/google-chrome') })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))

await p.goto(ADMIN)
await p.evaluate(() => { localStorage.setItem('hula.admin.lang', 'vi'); localStorage.removeItem('hula.builder.guideSeen') })
await p.reload()
await p.fill('input[type=email]', env('EMAIL', 'ui-24413@x.com'))
await p.fill('input[type=password]', env('PASSWORD', 'password123'))
await p.keyboard.press('Enter')
await p.waitForTimeout(2500)
const store = p.locator(`.panel >> text=${env('STORE', 'Tiệm Trà Sen')}`)
if (await store.count()) { await store.first().click(); await p.waitForTimeout(1500) }
await p.evaluate((id) => (location.hash = `#/pages/${id}`), PAGE)
await p.waitForTimeout(8000)

// --- tour: opens by itself on the first visit; every step but the first must cut a hole around something
const bad = []
for (let i = 1; ; i++) {
  await p.waitForTimeout(400)
  const s = await p.evaluate(() => ({ title: document.querySelector('#tour-title')?.textContent, hole: !!document.querySelector('.tour-hole'), count: document.querySelector('.tour-count')?.textContent }))
  if (!s.title) { bad.push(`step ${i}: tour not open`); break }
  console.log(s.count, s.title, s.hole ? '' : '(no highlight)')
  if (i > 1 && !s.hole) bad.push(`step ${i} "${s.title}" highlights nothing`)
  const next = p.locator('.tour-card button:has-text("Tiếp")')
  if (!(await next.count())) break
  await next.click()
}
await p.locator('.tour-card button:has-text("Xong")').click()

// --- screenshots for the Guide tab (HelpPage.tsx: chapter -> /help/<img>.jpg)
if (process.argv.includes('--shots')) {
  const shot = async (name, clip) => { await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}${name}.jpg`, type: 'jpeg', quality: 78, clip }); console.log('shot', name) }
  const f = p.frameLocator('iframe').first()
  const side = () => p.locator('[class*="_Sidebar_"]:visible').last()
  const toLabel = async (text) => { await side().getByText(text, { exact: true }).first().scrollIntoViewIfNeeded() }
  // only selects blocks and switches panels: the draft must not change (the save badge is checked at the end)
  const status = () => p.locator('.save-status').first().textContent()
  const before = await status()
  await shot('editor')
  // select blocks in the Outline tab, then back to Blocks: clicking the canvas can hit "Change image" (edits the
  // draft) or another block's action bar, and a Row is all columns with no free spot to click
  const select = async (layer, sel) => {
    await p.locator('[class*="_NavItem_"] >> text=Bố cục').click(); await p.waitForTimeout(500)
    await p.locator('[class*="_Layer-name_"]:visible', { hasText: layer }).first().click(); await p.waitForTimeout(500)
    await p.locator('[class*="_NavItem_"] >> text=Khối').click()
    await f.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
  }
  await select('Bố cục cột', '.sec-row'); await shot('blocks')
  await select('Banner chính', '.sec-hero'); await shot('edit')
  await select('Con số', '.sec-stats')
  await toLabel('Kiểu'); await shot('style')
  await side().getByText('Trang', { exact: true }).first().click(); await p.waitForTimeout(600)
  await toLabel('Font tiêu đề'); await shot('look')
  await p.locator('.seo-preview:visible').first().scrollIntoViewIfNeeded(); await shot('seo')
  const bar = await p.locator('.builder-actions').first().boundingBox()
  await shot('publish', { x: 640, y: Math.max(0, bar.y - 40), width: 800, height: 210 })
  await p.locator('[class*="_ViewportButton-inner_"]').first().click(); await shot('mobile')
  await p.locator('[class*="_ViewportButton-inner_"]').nth(2).click()
  await p.locator('[class*="_NavItem_"] >> text=Thư viện').click(); await shot('library')
  await p.locator('[class*="_NavItem_"] >> text=Trợ lý AI').click(); await shot('ai')
  if ((await status()) !== before) bad.push(`the draft changed while taking screenshots ("${before}" -> "${await status()}"): restore it`)
  await p.evaluate(() => (location.hash = '#/pagelist')); await p.waitForTimeout(2500); await shot('pages')
}

await b.close()
if (errors.length) bad.push(...errors.map((e) => `page error: ${e}`))
if (bad.length) { console.error('FAIL\n' + bad.join('\n')); process.exit(1) }
console.log('OK')
