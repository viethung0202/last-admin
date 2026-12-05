import { useState } from 'react'
import { createUsePuck, useGetPuck } from '@puckeditor/core'
import type { ComponentData, Config } from '@puckeditor/core'
import { apiRequest, useMutation } from '../lib/api'
import { t } from '../lib/i18n'

const usePuck = createUsePuck()

type Block = { type: string; props: Record<string, unknown> }
export type Saved = { id: string; name: string; data: Block }

// Ready-made sets of blocks (Gutenberg "patterns", Elementor "kits"): layout and style only,
// the texts are each block's defaults, so the merchant edits them on the canvas.
const PATTERNS: Array<{ name: string; hint: string; blocks: Block[] }> = [
  {
    name: 'Landing page',
    hint: 'Big hero, reasons to buy, products',
    blocks: [
      { type: 'Hero', props: { height: 'large', align: 'center', style: { animation: 'fade' } } },
      { type: 'Features', props: { style: { animation: 'slide-up' } } },
      { type: 'ProductGrid', props: { style: { background: 'surface' } } },
    ],
  },
  {
    name: 'Flash sale',
    hint: 'Countdown, scrolling products, announcement',
    blocks: [
      { type: 'Banner', props: { tone: 'accent' } },
      { type: 'Countdown', props: { style: { background: 'accent', animation: 'zoom' } } },
      { type: 'ProductGrid', props: { title: '', layout: 'scroll' } },
    ],
  },
  {
    name: 'Brand story',
    hint: 'Story, numbers, customer quotes',
    blocks: [
      { type: 'ImageWithText', props: { style: { animation: 'slide-left' } } },
      { type: 'Stats', props: { style: { background: 'dark' } } },
      { type: 'Testimonials', props: { style: { animation: 'slide-up' } } },
    ],
  },
  {
    name: 'Product showcase',
    hint: 'Slideshow, shoppable photo, products',
    blocks: [
      { type: 'Slideshow', props: {} },
      { type: 'Lookbook', props: { style: { animation: 'fade' } } },
      { type: 'ProductGrid', props: { layout: 'scroll' } },
    ],
  },
  {
    name: '3D experience',
    hint: '3D model, before/after, reasons',
    blocks: [
      { type: 'Model3D', props: { style: { background: 'surface' } } },
      { type: 'BeforeAfter', props: { style: { width: 'narrow' } } },
      { type: 'Features', props: { columns: 4 } },
    ],
  },
  {
    name: 'Customer help',
    hint: 'Info tabs and FAQ',
    blocks: [
      { type: 'Tabs', props: { style: { width: 'narrow' } } },
      { type: 'FAQ', props: { style: { width: 'narrow', background: 'surface' } } },
    ],
  },
]

// a copy with fresh ids (blocks inside Columns too), filled with the block's defaults
function fresh(block: Block, config: Config): ComponentData {
  const def = config.components[block.type]
  const props: Record<string, unknown> = { ...def?.defaultProps, ...block.props, id: `${block.type}-${crypto.randomUUID()}` }
  if (def?.defaultProps?.style) props.style = { ...(def.defaultProps.style as object), ...(block.props.style as object) }
  for (const [key, value] of Object.entries(props)) {
    if (Array.isArray(value) && value.every((x) => x && typeof x === 'object' && 'type' in x && 'props' in x)) {
      props[key] = value.map((child: Block) => fresh(child, config))
    }
  }
  return { type: block.type, props } as ComponentData
}

// Left-rail "Library": patterns and the store's saved blocks; inserts after the selected block (or at the end)
export function LibraryPanel({ slug, token, config, notify, saved }: {
  slug: string
  token: string
  config: Config
  notify: (message: string) => void
  saved: { data: Saved[]; isLoading: boolean; setData: (rows: Saved[]) => void }
}) {
  const getPuck = useGetPuck()
  const dispatch = usePuck((s) => s.dispatch)
  const selected = usePuck((s) => s.selectedItem)
  const [name, setName] = useState('')
  const base = `/stores/${slug}/saved-blocks`
  const save = useMutation<Block, Saved>((data) => apiRequest(base, { method: 'POST', token, body: JSON.stringify({ name: name.trim(), data }) }), {
    onSuccess: (row) => {
      saved.setData([row, ...saved.data])
      setName('')
      notify(t('Block saved to the library'))
    },
    onError: notify,
  })
  // overwrite a saved block with the selected one: every Synced copy of it changes, on the live store too
  const update = useMutation<{ id: string; data: Block }, Saved>(
    ({ id, data }) => apiRequest(`${base}/${id}`, { method: 'PUT', token, body: JSON.stringify({ data }) }),
    {
      onSuccess: (row) => {
        saved.setData(saved.data.map((s) => (s.id === row.id ? row : s)))
        notify(t('Saved block updated on every page'))
      },
      onError: notify,
    },
  )
  const remove = useMutation<string, unknown>((id) => apiRequest(`${base}/${id}`, { method: 'DELETE', token }), {
    onSuccess: (_, id) => saved.setData(saved.data.filter((s) => s.id !== id)),
    onError: notify,
  })

  function insert(blocks: Block[]) {
    const puck = getPuck()
    const data = puck.appState.data
    const id = puck.selectedItem?.props.id
    const index = id ? data.content.findIndex((b) => b.props.id === id) : -1
    const at = index >= 0 ? index + 1 : data.content.length
    const added = blocks.filter((b) => config.components[b.type]).map((b) => fresh(b, config))
    dispatch({ type: 'setData', data: { ...data, content: [...data.content.slice(0, at), ...added, ...data.content.slice(at)] } })
    notify(t('Added {count} blocks', { count: added.length }))
  }

  const selectedBlock = (): Block | undefined => {
    if (!selected || selected.type === 'Synced') return undefined
    const { id: _id, ...props } = selected.props
    return { type: selected.type, props }
  }
  const selectedLabel = selected ? t(String(config.components[selected.type]?.label ?? selected.type)) : ''
  return (
    <div className="library">
      <h3>{t('Patterns')}</h3>
      <p className="muted">{selected ? t('Inserted after "{name}".', { name: selectedLabel }) : t('Inserted at the end of the page.')}</p>
      {PATTERNS.map((p) => (
        <button key={p.name} type="button" className="library-item" onClick={() => insert(p.blocks)}>
          <strong>{t(p.name)}</strong>
          <small>{t(p.hint)}</small>
          <span className="library-chips">
            {p.blocks.map((b, i) => (
              <span key={i}>{t(String(config.components[b.type]?.label ?? b.type))}</span>
            ))}
          </span>
        </button>
      ))}

      <h3>{t('Saved blocks')}</h3>
      <form
        className="library-save"
        onSubmit={(e) => {
          e.preventDefault()
          const block = selectedBlock()
          if (block) void save.mutate(block).catch(() => undefined)
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={selected ? t('Name for "{name}"', { name: selectedLabel }) : t('Select a block on the page first')} disabled={!selected} />
        <button type="submit" disabled={!selected || !name.trim() || save.isPending}>
          {t('Save')}
        </button>
      </form>
      {saved.data.length === 0 && !saved.isLoading ? <p className="muted">{t('Save a block you styled to reuse it on other pages.')}</p> : null}
      {saved.data.map((s) => (
        <div key={s.id} className="library-item saved">
          <button type="button" onClick={() => insert([s.data])}>
            <strong>{s.name}</strong>
            <small>{t(String(config.components[s.data.type]?.label ?? s.data.type))}</small>
          </button>
          <span className="library-actions">
            <button type="button" className="secondary" title={t('Insert synced: edits to the saved block show on every page')} onClick={() => insert([{ type: 'Synced', props: { blockId: s.id } }])}>
              ⇄
            </button>
            <button
              type="button"
              className="secondary"
              title={t('Update from the selected block')}
              disabled={!selectedBlock() || update.isPending}
              onClick={() => {
                const block = selectedBlock()
                if (block && confirm(t('Replace "{name}" with the selected block on every page?', { name: s.name }))) void update.mutate({ id: s.id, data: block }).catch(() => undefined)
              }}
            >
              ⟳
            </button>
          <button type="button" className="secondary" aria-label={t('Delete')} onClick={() => void remove.mutate(s.id).catch(() => undefined)}>
            ✕
          </button>
          </span>
        </div>
      ))}
    </div>
  )
}
