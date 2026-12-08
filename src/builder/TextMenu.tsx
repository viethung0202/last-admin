import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { createUsePuck } from '@puckeditor/core'
import type { ComponentData } from '@puckeditor/core'
import { t } from '../lib/i18n'
import { FONT_SIZES } from './sections'

const usePuck = createUsePuck()
type Open = { x: number; y: number; id: string; field: string }

// Right-click a text on the canvas (PowerPoint style) -> font size menu for that text field. The canvas marks each
// inline text with data-field (PageEditorPage markInline) inside Puck's [data-puck-component=<id>] wrapper.
// ponytail: sizes the whole field, not just the highlighted words (that would need rich text in the page data).
export function CanvasTextMenu({ document: doc, children }: { document?: Document; children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null)
  const getItemById = usePuck((s) => s.getItemById)
  const getSelectorForId = usePuck((s) => s.getSelectorForId)
  const dispatch = usePuck((s) => s.dispatch)

  useEffect(() => {
    if (!doc) return
    const frame = doc.defaultView?.frameElement as HTMLIFrameElement | null
    const menu = (e: MouseEvent) => {
      // the canvas has its own window, so its nodes are not `instanceof Element` of this one
      const target = e.target && 'closest' in (e.target as object) ? (e.target as Element) : null
      // on the text itself, or beside it on the same line/paragraph (a heading is wider than its words)
      const marks = target?.querySelectorAll('[data-field]')
      const field = (target?.closest('[data-field]') ?? (marks?.length === 1 ? marks[0] : null))?.getAttribute('data-field')
      const id = target?.closest('[data-puck-component]')?.getAttribute('data-puck-component')
      if (!field || !id || !frame) return setOpen(null)
      e.preventDefault()
      // the iframe is scaled to fit the canvas: map its coordinates onto the admin window
      const box = frame.getBoundingClientRect()
      const scale = box.width / (frame.clientWidth || box.width)
      setOpen({ x: Math.min(box.left + e.clientX * scale, window.innerWidth - 230), y: Math.min(box.top + e.clientY * scale, window.innerHeight - 230), id, field })
    }
    const close = () => setOpen(null)
    doc.addEventListener('contextmenu', menu)
    doc.addEventListener('pointerdown', close)
    doc.addEventListener('scroll', close, true)
    return () => {
      doc.removeEventListener('contextmenu', menu)
      doc.removeEventListener('pointerdown', close)
      doc.removeEventListener('scroll', close, true)
    }
  }, [doc])

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    const away = (e: PointerEvent) => !(e.target instanceof Element && e.target.closest('.text-menu')) && setOpen(null)
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', away)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', away)
    }
  }, [open])

  const item = open ? getItemById(open.id) : undefined
  const sizes = ((item?.props as { fontSizes?: Record<string, string> } | undefined)?.fontSizes ?? {}) as Record<string, string>
  const pick = (value: string) => {
    const selector = open && getSelectorForId(open.id)
    if (!open || !item || !selector) return
    const { [open.field]: _old, ...rest } = sizes
    const fontSizes = value ? { ...rest, [open.field]: value } : rest
    dispatch({ type: 'replace', destinationIndex: selector.index, destinationZone: selector.zone, data: { ...item, props: { ...item.props, fontSizes } } as ComponentData })
    setOpen(null)
  }

  return (
    <>
      {children}
      {open && item
        ? createPortal(
            <div className="text-menu" role="menu" style={{ left: open.x, top: open.y }}>
              <strong>{t('Font size')}</strong>
              <div className="text-menu-sizes">
                {FONT_SIZES.map((n) => (
                  <button key={n} type="button" role="menuitemradio" aria-checked={sizes[open.field] === n} className={sizes[open.field] === n ? 'on' : ''} onClick={() => pick(n)}>
                    {n}
                  </button>
                ))}
              </div>
              <button type="button" role="menuitem" className="text-menu-reset" onClick={() => pick('')}>
                {t('Default size')}
              </button>
            </div>,
            window.document.body,
          )
        : null}
    </>
  )
}
