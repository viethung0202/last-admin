import { useState } from 'react'
import { createUsePuck } from '@puckeditor/core'
import type { ComponentData } from '@puckeditor/core'
import { apiRequest } from '../lib/api'
import { t } from '../lib/i18n'
import type { AiJob } from '../lib/types'

const usePuck = createUsePuck()
const ROOT_ZONE = 'root:default-zone'
type Props = Record<string, unknown>

// Section-level AI reuses the whole-page job (POST /ai/pages): the brief gets the phrase the model was
// trained to answer with that section type, and we keep only that section from the generated page.
// ponytail: costs a full page generation per section; add a /generate-section endpoint if that gets slow.
const KINDS: Record<string, { label: string; hint: (brief: string) => string; from: string[] }> = {
  Hero: { label: 'Hero banner', hint: (b) => b, from: ['Hero'] },
  Banner: { label: 'Announcement banner', hint: (b) => `${b}. Có banner khuyến mãi "${b.replace(/"/g, '').slice(0, 70)}"`, from: ['Banner'] },
  RichText: { label: 'Rich text', hint: (b) => `${b}. Có phần câu chuyện thương hiệu.`, from: ['RichText', 'ImageWithText'] },
  // a card inside Columns: rewritten only (new cards are added by dropping into a Columns block)
  Card: { label: 'Card', hint: (b) => `${b}. Có phần câu chuyện thương hiệu.`, from: ['ImageWithText', 'RichText'] },
  ImageWithText: { label: 'Image with text', hint: (b) => `${b}. Có phần câu chuyện thương hiệu.`, from: ['ImageWithText', 'RichText'] },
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

async function generate(slug: string, token: string, type: string, brief: string) {
  const job = await apiRequest<AiJob>(`/stores/${slug}/ai/pages`, { method: 'POST', token, body: JSON.stringify({ brief: KINDS[type].hint(brief).slice(0, 2000), section: type }) })
  for (let i = 0; i < 150; i++) {
    await new Promise((r) => setTimeout(r, 2000))
    const done = await apiRequest<AiJob>(`/stores/${slug}/ai/pages/${job.id}`, { token })
    if (done.status === 'FAILED') throw new Error(done.error ?? t('AI generation failed'))
    if (done.status !== 'SUCCEEDED') continue
    const content = (done.result as { content?: Array<{ type: string; props: Props }> })?.content ?? []
    const section = KINDS[type].from.map((from) => content.find((s) => s.type === from)).find(Boolean)
    if (!section) throw new Error(t('The AI did not write this kind of section. Try a more specific brief.'))
    const { id: _id, ...props } = adapt(type, section)
    return props
  }
  throw new Error(t('The AI is taking too long. Try again later.'))
}

// Shown above the fields panel: rewrite the selected section, or (nothing selected) add a new one.
export function AiSectionPanel({ slug, token, notify }: { slug: string; token: string; notify: (message: string) => void }) {
  const selected = usePuck((s) => s.selectedItem)
  const selector = usePuck((s) => s.appState.ui.itemSelector)
  const dispatch = usePuck((s) => s.dispatch)
  const [brief, setBrief] = useState('')
  const [newType, setNewType] = useState('Hero')
  const [busy, setBusy] = useState(false)

  const type = selected ? selected.type : newType
  if (selected && !KINDS[type]) {
    return <div className="ai-section muted">{t('AI can rewrite these sections: {list}.', { list: Object.values(KINDS).map((k) => t(k.label)).join(', ') })}</div>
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
        {busy ? t('Writing… (up to a minute)') : selected ? t('Rewrite with AI') : t('Create with AI')}
      </button>
    </div>
  )
}
