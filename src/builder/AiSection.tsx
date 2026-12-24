import { useState } from 'react'
import { createUsePuck } from '@puckeditor/core'
import type { ComponentData } from '@puckeditor/core'
import { copyFields, rewriteFields, runAiJob } from '../lib/ai'
import type { RewriteAction } from '../lib/ai'
import { t } from '../lib/i18n'

const usePuck = createUsePuck()
const ROOT_ZONE = 'root:default-zone'
// one-click rewrites of the selected block's own texts (any block type)
const QUICK: Array<[RewriteAction, string]> = [['shorter', 'Shorter'], ['formal', 'More formal'], ['warm', 'Friendlier'], ['english', 'To English']]
type Props = Record<string, unknown>

// Section-level AI: a job with `section` (POST /ai/pages) makes the AI service write just that one section
// (/generate-section, a few seconds; own daily quota AI_SECTION_DAILY_LIMIT). The hint adds the phrase the model
// was trained to answer with that section type, which still improves its copy.
const KINDS: Record<string, { label: string; hint: (brief: string) => string; from: string[] }> = {
  Hero: { label: 'Hero banner', hint: (b) => b, from: ['Hero'] },
  Banner: { label: 'Announcement banner', hint: (b) => `${b}. Có banner khuyến mãi "${b.replace(/"/g, '').slice(0, 70)}"`, from: ['Banner'] },
  RichText: { label: 'Rich text', hint: (b) => `${b}. Có phần câu chuyện thương hiệu.`, from: ['RichText', 'ImageWithText'] },
  // a card inside Columns: rewritten only (new cards are added by dropping into a Columns block)
  Card: { label: 'Card', hint: (b) => `${b}. Có phần câu chuyện thương hiệu.`, from: ['ImageWithText', 'RichText'] },
  ImageWithText: { label: 'Image with text', hint: (b) => `${b}. Có phần câu chuyện thương hiệu.`, from: ['ImageWithText', 'RichText'] },
  // the info blocks the model also learned (hula_ai/banks.py PHRASE); numbers / end time come from the brief
  FAQ: { label: 'FAQ', hint: (b) => `${b}. Có phần câu hỏi thường gặp.`, from: ['FAQ'] },
  Testimonials: { label: 'Testimonials', hint: (b) => `${b}. Có phần cảm nhận khách hàng.`, from: ['Testimonials'] },
  Features: { label: 'Icon list', hint: (b) => `${b}. Có phần lý do nên chọn cửa hàng.`, from: ['Features'] },
  Stats: { label: 'Numbers', hint: (b) => `${b}. Có phần số liệu nổi bật.`, from: ['Stats'] },
  Countdown: { label: 'Countdown', hint: (b) => `${b}. Có đồng hồ đếm ngược khuyến mãi.`, from: ['Countdown'] },
}

// RichText and ImageWithText carry the same story copy under different prop names
function adapt(type: string, section: { type: string; props: Props }): Props {
  const p = section.props
  if (type === section.type) return p
  if (type === 'Card') return { title: p.title ?? p.heading, text: p.text }
  return type === 'ImageWithText' ? { title: p.heading, text: p.text } : { heading: p.title, text: p.text }
}

// what the section says now, so "Rewrite" works without a brief
function currentText(props: Props) {
  return ['title', 'heading', 'subtitle', 'text'].map((k) => props[k]).filter((v) => typeof v === 'string' && v).join('. ')
}

export async function generate(slug: string, token: string, type: string, brief: string) {
  const result = await runAiJob<{ content?: Array<{ type: string; props: Props }>; backend?: string }>(slug, token, { brief: KINDS[type].hint(brief).slice(0, 2000), section: type })
  const content = result?.content ?? []
  const section = KINDS[type].from.map((from) => content.find((s) => s.type === from)).find(Boolean)
  if (!section) throw new Error(t('The AI did not write this kind of section. Try a more specific brief.'))
  const { id: _id, ...props } = adapt(type, section)
  // the fine-tuned model writes a whole store's home-page copy from the brief (a promo ends up in a Banner, the Hero
  // gets a generic slogan): the base model then rewrites this block's top texts to say what the brief asks.
  // Gemini already follows the brief, and that rewrite flattens its evocative titles, so it is skipped there.
  const texts = Object.fromEntries(Object.entries(props).filter(([k, v]) => FOLLOW_KEYS.includes(k) && typeof v === 'string' && v.trim())) as Record<string, string>
  if (type === 'Banner' || result?.backend === 'gemini' || !Object.keys(texts).length) return props // a Banner already carries the brief's words
  const followed = await rewriteFields(slug, token, 'follow', texts, brief).catch(() => ({})) // ponytail: on failure keep the model's copy
  return { ...props, ...followed }
}
const FOLLOW_KEYS = ['title', 'heading', 'subtitle', 'text', 'buttonLabel']

// Shown above the fields panel: rewrite the selected section, or (nothing selected) add a new one.
export function AiSectionPanel({ slug, token, notify }: { slug: string; token: string; notify: (message: string) => void }) {
  const selected = usePuck((s) => s.selectedItem)
  const selector = usePuck((s) => s.appState.ui.itemSelector)
  const dispatch = usePuck((s) => s.dispatch)
  const [brief, setBrief] = useState('')
  const [newType, setNewType] = useState('Hero')
  const [busy, setBusy] = useState(false)
  const config = usePuck((s) => s.config)

  const type = selected ? selected.type : newType
  const fields = selected ? copyFields(selected.props, config.components[type]?.fields as Record<string, { type?: string }> | undefined) : {}

  async function quick(action: RewriteAction) {
    if (!selected || !selector) return
    const old = selected
    setBusy(true)
    try {
      const next = await rewriteFields(slug, token, action, fields)
      if (!Object.keys(next).length) throw new Error(t('The AI service sent no text'))
      dispatch({ type: 'replace', destinationIndex: selector.index, destinationZone: selector.zone ?? ROOT_ZONE, data: { type, props: { ...old.props, ...next, id: old.props.id } } as ComponentData })
      notify(t('Section rewritten. Undo with Ctrl+Z if you prefer the old one.'))
    } catch (e) {
      notify(e instanceof Error ? e.message : t('AI generation failed'))
    } finally {
      setBusy(false)
    }
  }

  const chips = Object.keys(fields).length ? (
    <div className="ai-chips">
      {QUICK.map(([action, label]) => (
        <button key={action} type="button" className="ai-chip" disabled={busy} onClick={() => void quick(action)}>
          {t(label)}
        </button>
      ))}
    </div>
  ) : null

  if (selected && !KINDS[type]) {
    return chips ? (
      <div className="ai-section">
        <strong>{t('Quick edit with AI')}</strong>
        {chips}
        {busy ? <span className="muted">{t('Writing…')}</span> : null}
      </div>
    ) : null
  }

  async function run() {
    const old = selected
    const text = brief.trim() || (old ? currentText(old.props) : '')
    if (text.length < 5) return notify(t('Describe what the section should say.'))
    setBusy(true)
    try {
      const props = await generate(slug, token, type, text)
      if (old && selector) {
        // keep fields the AI doesn't write (image, height, link...) and the id Puck tracks the block by
        const data = { type, props: { ...old.props, ...props, id: old.props.id } } as ComponentData
        dispatch({ type: 'replace', destinationIndex: selector.index, destinationZone: selector.zone ?? ROOT_ZONE, data })
      } else {
        const item = { type, props: { ...props, id: `${type}-${crypto.randomUUID()}` } } as ComponentData
        dispatch({ type: 'setData', data: (prev) => ({ content: [...prev.content, item] }) })
      }
      setBrief('')
      notify(old ? t('Section rewritten. Undo with Ctrl+Z if you prefer the old one.') : t('Section added at the end of the page'))
    } catch (e) {
      notify(e instanceof Error ? e.message : t('AI generation failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ai-section">
      <strong>{selected ? t('Rewrite with AI') : t('Create a section with AI')}</strong>
      {chips}
      {selected ? null : (
        <select value={newType} onChange={(e) => setNewType(e.target.value)} aria-label={t('Section type')}>
          {Object.entries(KINDS).filter(([k]) => k !== 'Card').map(([k, kind]) => (
            <option key={k} value={k}>
              {t(kind.label)}
            </option>
          ))}
        </select>
      )}
      <textarea
        rows={2}
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        placeholder={selected ? t('Optional: what to change, e.g. warmer tone, mention free shipping') : t('e.g. Summer sale 20% off all dresses')}
      />
      <button type="button" disabled={busy} onClick={() => void run()}>
        {busy ? t('Writing… (about 15 seconds)') : selected ? t('Rewrite with AI') : t('Create with AI')}
      </button>
    </div>
  )
}
