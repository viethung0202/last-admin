import { useState } from 'react'
import { createUsePuck } from '@puckeditor/core'
import type { ComponentData, Config, Data } from '@puckeditor/core'
import { copyFields, rewriteFields, runAiJob } from '../lib/ai'
import type { RewriteAction } from '../lib/ai'
import { t } from '../lib/i18n'
import { vi } from '../lib/vi'

const usePuck = createUsePuck()
type Props = Record<string, unknown>
type Block = { item: ComponentData; zone: string; index: number }
type Fix = { label: string; run: () => Promise<void> | void }
export type Issue = { key: string; weight: number; text: string; block?: Block; fix?: Fix }

// every block, slots included (a slot zone is `${parentId}:${slotKey}`, as Puck names it)
function walk(content: ComponentData[], zone: string, out: Block[] = []) {
  content.forEach((item, index) => {
    out.push({ item, zone, index })
    for (const [key, value] of Object.entries(item.props as Props)) {
      if (Array.isArray(value) && value.every((v) => v && typeof v === 'object' && 'type' in v && 'props' in v)) walk(value as ComponentData[], `${item.props.id}:${key}`, out)
    }
  })
  return out
}

const LIST_BLOCKS = new Set(['FAQ', 'Testimonials', 'Stats', 'Features', 'ProductGrid', 'CollectionList', 'LogoList', 'Gallery', 'Tabs', 'Slideshow'])
// Puck gives list rows no id, but keep the check safe if one ever appears
const stripIds = (v: unknown) => (Array.isArray(v) ? v.map((r) => (r && typeof r === 'object' ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'id')) : r)) : v)
// sample text in either language: block defaults follow the admin language, but a block added in the other language keeps
// its English / Vietnamese sample. Compare both sides with every known string mapped to Vietnamese (rows without ids).
const asVi = (v: unknown) => JSON.stringify(stripIds(v), (_k, x: unknown) => (typeof x === 'string' ? (vi[x] ?? x) : x))
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const name = (config: Config, b: Block) => t(config.components[b.item.type]?.label ?? b.item.type)

// Rule-based check of the page a shop owner is editing; AI only writes the fixes. ponytail: fixed weights, no per-industry tuning.
export function reviewPage(data: Data, config: Config, home: boolean, seo: boolean): Omit<Issue, 'fix'>[] {
  const blocks = walk(data.content, 'root:default-zone')
  const root = (data.root?.props ?? {}) as Props
  const issues: Omit<Issue, 'fix'>[] = []
  if (seo && (!str(root.seoTitle) || !str(root.seoDescription))) issues.push({ key: 'seo', weight: 15, text: t('No Google title / description (SEO)') })
  if (!data.content.slice(0, 2).some((b) => b.type === 'Hero')) issues.push({ key: 'hero', weight: 15, text: t('No hero banner at the top: visitors do not see what the shop sells right away') })
  const hero = blocks.find((b) => b.item.type === 'Hero')
  if (!blocks.some((b) => str((b.item.props as Props).buttonLabel))) issues.push({ key: 'cta', weight: 15, text: t('No button leads visitors to your products'), block: hero })
  if (home && !blocks.some((b) => ['ProductGrid', 'CollectionList', 'ProductCarousel'].includes(b.item.type))) issues.push({ key: 'products', weight: 15, text: t('The home page shows no products') })
  if (data.content.length < 3) issues.push({ key: 'short', weight: 10, text: t('The page is very short: add a story, products or reviews') })
  for (const b of blocks) {
    const props = b.item.props as Props
    const defaults = (config.components[b.item.type]?.defaultProps ?? {}) as Props
    const fields = (config.components[b.item.type]?.fields ?? {}) as Record<string, { type?: string }>
    const texts = Object.entries(props).filter(([k, v]) => typeof v === 'string' && ['text', 'textarea'].includes(fields[k]?.type ?? ''))
    const id = String(props.id)
    // list blocks: a plain heading like "FAQ" / "Featured products" is fine as is; sample = the rows are untouched
    const list = LIST_BLOCKS.has(b.item.type)
    const sampleRows = list && Object.entries(defaults).some(([k, v]) => Array.isArray(v) && v.length && asVi(props[k]) === asVi(v))
    if (sampleRows || texts.some(([k, v]) => v && asVi(v) === asVi(defaults[k]) && !/link|url/i.test(k) && !(list && k === 'title'))) issues.push({ key: `sample:${id}`, weight: 8, text: t('{block}: still the sample text', { block: name(config, b) }), block: b })
    if (texts.some(([k, v]) => fields[k]?.type === 'textarea' && String(v).length > 600)) issues.push({ key: `long:${id}`, weight: 5, text: t('{block}: text is long, visitors may skip it', { block: name(config, b) }), block: b })
    // a FAQ with no questions, a gallery with no photos...: the block shows as an empty box on the live page
    const emptyList = Object.entries(defaults).some(([k, v]) => Array.isArray(v) && v.length && Array.isArray(props[k]) && !(props[k] as unknown[]).length)
    if (emptyList) issues.push({ key: `empty:${id}`, weight: 8, text: t('{block}: empty, nothing in it yet', { block: name(config, b) }), block: b })
    if (['Image', 'ImageWithText'].includes(b.item.type) && !str(props.imageUrl)) issues.push({ key: `img:${id}`, weight: 8, text: t('{block}: no image yet', { block: name(config, b) }), block: b })
    else if (b.item.type === 'Image' && !str(props.alt)) issues.push({ key: `alt:${id}`, weight: 3, text: t('{block}: no alt text (blind visitors and Google)', { block: name(config, b) }), block: b })
  }
  return issues
}

// why each rule exists and where it comes from (shown under "Why?"): the weights are Hula's own, the advice is not
type Why = { why: string; source: string; url: string }
const NNG_HOME = 'https://www.nngroup.com/articles/top-ten-guidelines-for-homepage-usability/'
export const WHY: Record<string, Why> = {
  seo: { why: 'Google shows this title and description in its results; without them it guesses from the page text.', source: 'Google Search Central: title links, snippets; Lighthouse "meta description"', url: 'https://developers.google.com/search/docs/appearance/snippet' },
  hero: { why: 'The top of the page should say in one line what the shop sells, so a first-time visitor knows they are in the right place.', source: 'NN/g: Top 10 Guidelines for Homepage Usability (#1 tagline)', url: NNG_HOME },
  cta: { why: 'Visitors should see the main task (buying) right away, with a clear button to start it.', source: 'NN/g: Top 10 Guidelines for Homepage Usability (#4 high-priority tasks)', url: NNG_HOME },
  products: { why: 'Showing real products on the home page tells visitors what the shop offers faster than any description.', source: 'NN/g: Top 10 Guidelines for Homepage Usability (#6 real content)', url: NNG_HOME },
  short: { why: 'A page with one or two blocks gives visitors little reason to trust the shop or keep browsing.', source: "Hula's own rule (no outside source)", url: '' },
  sample: { why: 'Sample text makes the shop look unfinished, which lowers visitors\' trust.', source: 'NN/g: Trustworthiness in Web Design', url: 'https://www.nngroup.com/articles/trustworthy-design/' },
  long: { why: 'Most visitors scan a web page instead of reading word by word: long blocks get skipped.', source: 'NN/g: How Users Read on the Web', url: 'https://www.nngroup.com/articles/how-users-read-on-the-web/' },
  img: { why: 'Real photos of the products or the shop carry information visitors look for; an empty image box looks broken.', source: 'NN/g: Photos as Web Content', url: 'https://www.nngroup.com/articles/photos-as-web-content/' },
  empty: { why: 'An empty block shows visitors a heading with nothing under it, which makes the shop look unfinished.', source: 'NN/g: Trustworthiness in Web Design', url: 'https://www.nngroup.com/articles/trustworthy-design/' },
  alt: { why: 'Screen readers read the alt text to blind visitors, and Google uses it to understand the image.', source: 'axe / Lighthouse rule "image-alt"; Google Images SEO', url: 'https://dequeuniversity.com/rules/axe/4.10/image-alt' },
}
// the rules with their weights, for "How is the score worked out?"
const RULES: Array<[string, string, number]> = [
  ['seo', 'Google title and description', 15], ['hero', 'Hero banner at the top', 15], ['cta', 'A button to the products', 15], ['products', 'Products on the home page', 15],
  ['short', 'At least 3 blocks', 10], ['sample', 'No sample text left (per block)', 8], ['img', 'Image blocks have an image (per block)', 8],
  ['empty', 'List blocks are not empty (per block)', 8],
  ['long', 'Long texts under 600 characters (per block)', 5], ['alt', 'Images have alt text (per block)', 3],
]

export const score = (issues: { weight: number }[]) => Math.max(0, 100 - issues.reduce((s, i) => s + i.weight, 0))

export function PageReviewPanel({ slug, token, pageSlug, shopName, notify }: { slug: string; token: string; pageSlug: string; shopName: string; notify: (m: string) => void }) {
  const data = usePuck((s) => s.appState.data)
  const config = usePuck((s) => s.config)
  const dispatch = usePuck((s) => s.dispatch)
  const [busy, setBusy] = useState('')
  // AI advice on the copy: the block it is about is kept by id, so it still points right after other edits
  const [tips, setTips] = useState<Array<{ id: string | null; text: string; fix: string }> | null>(null)

  const home = pageSlug === 'home'
  const special = ['header', 'footer', 'product', 'collection'].includes(pageSlug)
  const blocks = walk(data.content, 'root:default-zone')
  const pageText = blocks.map((b) => ['title', 'heading', 'subtitle', 'text'].map((k) => str((b.item.props as Props)[k])).filter(Boolean).join('. ')).filter(Boolean).join(' ').slice(0, 1500)

  const select = (b: Block) => dispatch({ type: 'setUi', ui: { itemSelector: { index: b.index, zone: b.zone } } })
  const patch = (b: Block, props: Props) =>
    dispatch({ type: 'replace', destinationIndex: b.index, destinationZone: b.zone, data: { ...b.item, props: { ...b.item.props, ...props, id: b.item.props.id } } as ComponentData })
  const ai = (b: Block, action: RewriteAction) => async () => {
    let fields = copyFields(b.item.props as Props, config.components[b.item.type]?.fields as Record<string, { type?: string }> | undefined)
    const fixed: Props = {}
    if (action === 'personalize') {
      // only what is still sample text; a sample button label gets a plain Vietnamese one (the model keeps "Shop all")
      const defaults = (config.components[b.item.type]?.defaultProps ?? {}) as Props
      fields = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v === defaults[k]))
      if (fields.buttonLabel) fixed.buttonLabel = 'Xem sản phẩm'
      delete fields.buttonLabel
    }
    patch(b, { ...(Object.keys(fields).length ? await rewriteFields(slug, token, action, fields, `${shopName}. ${pageText}`) : {}), ...fixed })
  }

  const issues: Issue[] = special ? [] : reviewPage(data, config, home, true).map((issue) => {
    const b = issue.block
    const fix: Fix | undefined =
      issue.key === 'seo' ? { label: t('Fix it for me'), run: async () => {
        const root = (data.root?.props ?? {}) as Props
        const next = await rewriteFields(slug, token, 'seo', { seoTitle: str(root.seoTitle) || shopName, seoDescription: str(root.seoDescription) || pageText.slice(0, 155) || shopName }, pageText)
        dispatch({ type: 'replaceRoot', root: { ...data.root, props: { ...root, ...next } } })
      } }
      : issue.key === 'hero' ? { label: t('Fix it for me'), run: () => dispatch({ type: 'insert', componentType: 'Hero', destinationIndex: 0, destinationZone: 'root:default-zone' }) }
      : issue.key === 'cta' && b ? { label: t('Fix it for me'), run: () => patch(b, { buttonLabel: 'Xem sản phẩm', buttonLink: '#/collections/all' }) }
      : issue.key === 'products' ? { label: t('Fix it for me'), run: () => dispatch({ type: 'insert', componentType: 'ProductGrid', destinationIndex: Math.min(1, data.content.length), destinationZone: 'root:default-zone' }) }
      : issue.key.startsWith('sample:') && b ? { label: t('Fix it for me'), run: ai(b, 'personalize') }
      : issue.key.startsWith('long:') && b ? { label: t('Shorten it'), run: ai(b, 'shorter') }
      : b ? { label: t('Show'), run: () => select(b) }
      : undefined
    return { ...issue, fix }
  })
  const value = special ? 100 : score(issues)
  // a block the score already flags (sample text, long text...) is not repeated under AI feedback
  const flagged = new Set(issues.map((x) => x.block?.item.props.id).filter(Boolean))
  // keys keep the index in `tips`, which run() uses to drop a tip once fixed
  const tipIssues: Issue[] = (tips ?? []).flatMap((tip, i) => (tip.id && flagged.has(tip.id) ? [] : [{ tip, i }])).map(({ tip, i }) => {
    const b = tip.id ? blocks.find((x) => x.item.props.id === tip.id) : undefined
    const fix: Fix | undefined =
      b && tip.fix !== 'none' ? { label: t('Fix it for me'), run: ai(b, tip.fix as RewriteAction) } : b ? { label: t('Show'), run: () => select(b) } : undefined
    return { key: `tip:${i}`, weight: 0, text: b ? `${name(config, b)}: ${tip.text}` : tip.text, fix }
  })

  async function askAi() {
    const sent = blocks.slice(0, 40)
    setBusy('ai-review')
    try {
      const result = await runAiJob<{ tips?: Array<{ block: number; text: string; fix: string }> }>(slug, token, {
        brief: 'review',
        section: 'Review',
        input: { blocks: sent.map((b) => ({ type: b.item.type, text: Object.values(copyFields(b.item.props as Props, config.components[b.item.type]?.fields as Record<string, { type?: string }> | undefined)).join(' | ').slice(0, 500) })) },
      })
      setTips((result?.tips ?? []).map((tip) => ({ id: tip.block >= 0 ? String(sent[tip.block]?.item.props.id ?? '') || null : null, text: tip.text, fix: tip.fix })))
    } catch (e) {
      notify(e instanceof Error ? e.message : t('AI generation failed'))
    } finally {
      setBusy('')
    }
  }

  // page settings (root fields) are shown when no block is selected; then jump to the SEO title box
  function openSeo() {
    dispatch({ type: 'setUi', ui: { itemSelector: null, rightSideBarVisible: true } })
    window.setTimeout(() => {
      // Puck keeps a hidden copy of the fields panel: take the one on screen
      const box = [...document.querySelectorAll<HTMLInputElement>('input[name="seoTitle"]')].find((x) => x.offsetParent)
      box?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      box?.focus({ preventScroll: true })
    }, 150)
  }

  async function run(issue: Issue) {
    if (!issue.fix) return
    setBusy(issue.key)
    try {
      await issue.fix.run()
      if (issue.fix.label === t('Show')) return
      notify(t('Fixed. Undo with Ctrl+Z if you prefer the old one.'))
      if (issue.key.startsWith('tip:')) setTips((all) => (all ?? []).filter((_, i) => `tip:${i}` !== issue.key))
    } catch (e) {
      notify(e instanceof Error ? e.message : t('AI generation failed'))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page-review">
      <div className={`page-review-score ${value >= 80 ? 'good' : value >= 50 ? 'ok' : 'bad'}`}>
        <strong>{value}</strong>/100
      </div>
      {special ? <p className="muted">{t('Header, footer and templates are not scored.')}</p> : null}
      {!special && !issues.length ? <p>{t('Looks good! Nothing to fix.')}</p> : null}
      <div className="page-review-actions">
        <button type="button" onClick={openSeo}>
          {t('Open SEO settings')}
        </button>
        {special ? null : (
          <button type="button" disabled={!!busy} onClick={() => void askAi()}>
            {busy === 'ai-review' ? t('AI is reading the page…') : t('AI feedback')}
          </button>
        )}
      </div>
      <IssueList issues={issues} busy={busy} run={run} />
      {special ? null : (
        <details className="page-review-rules">
          <summary>{t('How is the score worked out?')}</summary>
          <p className="muted">{t('Start at 100 and take off points for each rule the page misses. The points are Hula\'s own choice; the reason behind each rule comes from the source under "Why?".')}</p>
          <ul>
            {RULES.map(([key, label, weight]) => (
              <li key={key}>
                <span>{t(label)} <b>−{weight}</b></span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {tips ? (
        <>
          <strong className="page-review-sub">{t('AI feedback')}</strong>
          {tipIssues.length ? <IssueList issues={tipIssues} busy={busy} run={run} /> : <p className="muted">{t('The AI has nothing more to add.')}</p>}
        </>
      ) : null}
    </div>
  )
}

function IssueList({ issues, busy, run }: { issues: Issue[]; busy: string; run: (issue: Issue) => Promise<void> }) {
  return (
    <ul>
      {issues.map((issue) => (
        <li key={issue.key}>
          <span>
            {issue.text}
            <WhyNote rule={issue.key.split(':')[0]} weight={issue.weight} />
          </span>
          {issue.fix ? (
            <button type="button" disabled={!!busy} onClick={() => void run(issue)}>
              {busy === issue.key ? t('Writing…') : issue.fix.label}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

function WhyNote({ rule, weight }: { rule: string; weight: number }) {
  const why = WHY[rule]
  if (!why) return null
  return (
    <details className="page-review-why">
      <summary>{t('Why? (−{n} points)', { n: weight })}</summary>
      <p>{t(why.why)}</p>
      <p className="muted">
        {t('Source')}: {why.url ? <a href={why.url} target="_blank" rel="noreferrer">{t(why.source)}</a> : t(why.source)}
      </p>
    </details>
  )
}
