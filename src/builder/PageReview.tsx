import { useState } from 'react'
import { createUsePuck } from '@puckeditor/core'
import type { ComponentData, Config, Data } from '@puckeditor/core'
import { copyFields, rewriteFields } from '../lib/ai'
import type { RewriteAction } from '../lib/ai'
import { t } from '../lib/i18n'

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
    if (texts.some(([k, v]) => v && v === defaults[k] && !/link|url/i.test(k))) issues.push({ key: `sample:${id}`, weight: 8, text: t('{block}: still the sample text', { block: name(config, b) }), block: b })
    if (texts.some(([k, v]) => fields[k]?.type === 'textarea' && String(v).length > 600)) issues.push({ key: `long:${id}`, weight: 5, text: t('{block}: text is long, visitors may skip it', { block: name(config, b) }), block: b })
    if (['Image', 'ImageWithText'].includes(b.item.type) && !str(props.imageUrl)) issues.push({ key: `img:${id}`, weight: 8, text: t('{block}: no image yet', { block: name(config, b) }), block: b })
    else if (b.item.type === 'Image' && !str(props.alt)) issues.push({ key: `alt:${id}`, weight: 3, text: t('{block}: no alt text (blind visitors and Google)', { block: name(config, b) }), block: b })
  }
  return issues
}

export const score = (issues: { weight: number }[]) => Math.max(0, 100 - issues.reduce((s, i) => s + i.weight, 0))

export function PageReviewPanel({ slug, token, pageSlug, shopName, notify }: { slug: string; token: string; pageSlug: string; shopName: string; notify: (m: string) => void }) {
  const data = usePuck((s) => s.appState.data)
  const config = usePuck((s) => s.config)
  const dispatch = usePuck((s) => s.dispatch)
  const [busy, setBusy] = useState('')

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

  async function run(issue: Issue) {
    if (!issue.fix) return
    setBusy(issue.key)
    try {
      await issue.fix.run()
      if (issue.fix.label !== t('Show')) notify(t('Fixed. Undo with Ctrl+Z if you prefer the old one.'))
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
      <ul>
        {issues.map((issue) => (
          <li key={issue.key}>
            <span>{issue.text}</span>
            {issue.fix ? (
              <button type="button" disabled={!!busy} onClick={() => void run(issue)}>
                {busy === issue.key ? t('Writing…') : issue.fix.label}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
