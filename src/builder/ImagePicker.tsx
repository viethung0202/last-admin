import { useEffect, useRef, useState } from 'react'
import { registerOverlayPortal, useGetPuck } from '@puckeditor/core'
import type { ComponentData } from '@puckeditor/core'
import { apiRequest, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import type { Product } from '../lib/types'
import { UploadButton } from '../lib/upload'

// what the picker edits: the current URL and how to write the new one back into the page
export type ImageTarget = { current: string; apply: (url: string) => void }

// "Change image" chip drawn on a block image in the canvas. It lives inside Puck's tree,
// so it can write the new URL straight into the block's props (one undo step, like any edit).
export function ImageButton({ blockId, prop, list, onOpen }: {
  blockId: string
  prop: string
  list?: { key: string; index: number }
  onOpen: (target: ImageTarget) => void
}) {
  const getPuck = useGetPuck()
  const open = () => {
    const puck = getPuck()
    const item = puck.getItemById(blockId) as ComponentData | undefined
    if (!item) return
    const rows = list ? (Array.isArray(item.props[list.key]) ? (item.props[list.key] as Array<Record<string, unknown>>) : []) : []
    const current = String((list ? rows[list.index]?.[prop] : item.props[prop]) ?? '')
    onOpen({
      current,
      apply: (url) => {
        const now = getPuck()
        const fresh = now.getItemById(blockId) as ComponentData | undefined
        const selector = now.getSelectorForId(blockId)
        if (!fresh || !selector) return
        const props = list
          ? {
              ...fresh.props,
              [list.key]: (Array.isArray(fresh.props[list.key]) ? (fresh.props[list.key] as Array<Record<string, unknown>>) : []).map((row, i) =>
                i === list.index ? { ...row, [prop]: url } : row,
              ),
            }
          : { ...fresh.props, [prop]: url }
        now.dispatch({ type: 'replace', destinationIndex: selector.index, destinationZone: selector.zone, data: { ...fresh, props } })
      },
    })
  }
  return (
    <button
      type="button"
      className="sec-image-edit"
      ref={(el) => registerOverlayPortal(el, { disableDrag: true })}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        open()
      }}
    >
      🖼 {t('Change image')}
    </button>
  )
}

export function ImagePickerDialog({ slug, token, target, products, notify, onClose }: {
  slug: string
  token: string
  target: ImageTarget
  products: Product[]
  notify: (message: string) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState(target.current)
  useEffect(() => ref.current?.showModal(), [])
  // the store's own photos: every product image, once
  const photos = [...new Set(products.flatMap((p) => p.images.map((i) => i.url)))].slice(0, 40)
  // the photo sets the AI uses, by kind of shop (this shop's kind first)
  const samples = useQuery<Array<{ kind: string; label: string; photos: string[] }>>(['sample-photos', slug], () => apiRequest(`/stores/${slug}/ai/pages/photos`, { token }), { initialData: [] })
  const [kind, setKind] = useState('')
  const set = samples.data.find((k) => k.kind === kind) ?? samples.data[0]
  const thumb = (src: string) => src.replace('w=1600', 'w=320')
  const pick = (value: string) => {
    target.apply(value)
    onClose()
  }

  return (
    <dialog ref={ref} className="quick-product" onClose={onClose}>
      <div className="form-grid">
        <h2>{t('Change image')}</h2>
        {url ? <img className="quick-product-image" src={url} alt="" /> : null}
        <label>
          {t('Image URL')}
          <div className="inline-form">
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
            <UploadButton slug={slug} token={token} onUploaded={pick} onError={notify} />
          </div>
        </label>
        {photos.length > 0 ? (
          <>
            <p className="muted">{t('Or pick one of your product photos')}</p>
            <div className="image-picker-grid">
              {photos.map((src) => (
                <button key={src} type="button" className={src === url ? 'selected' : ''} onClick={() => pick(src)}>
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </>
        ) : null}
        {set ? (
          <>
            <div className="inline-form">
              <p className="muted">{t('Or a sample photo (free to use, from Unsplash)')}</p>
              <select aria-label={t('Kind of shop')} value={set.kind} onChange={(e) => setKind(e.target.value)}>
                {samples.data.map((k) => (
                  <option key={k.kind} value={k.kind}>{k.label || t('Other')}</option>
                ))}
              </select>
            </div>
            <div className="image-picker-grid">
              {set.photos.map((src) => (
                <button key={src} type="button" className={src === url ? 'selected' : ''} onClick={() => pick(src)}>
                  <img src={thumb(src)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </>
        ) : null}
        <div className="row-actions">
          {target.current ? (
            <button type="button" className="secondary" onClick={() => pick('')}>
              {t('Remove image')}
            </button>
          ) : null}
          <span style={{ flex: 1 }} />
          <button type="button" className="secondary" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" disabled={!/^https?:\/\//i.test(url.trim())} onClick={() => pick(url.trim())}>
            {t('Use this image')}
          </button>
        </div>
      </div>
    </dialog>
  )
}
