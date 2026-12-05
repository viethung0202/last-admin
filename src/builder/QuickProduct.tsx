import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { registerOverlayPortal } from '@puckeditor/core'
import { apiRequest } from '../lib/api'
import { t } from '../lib/i18n'
import type { Collection, Product, ProductStatus } from '../lib/types'
import { VariantsEditor, blankRow } from '../components/VariantsEditor'
import type { Option, Row } from '../components/VariantsEditor'
import { ModelField } from './ModelField'
import { UploadButton } from '../lib/upload'
import { AiDescribeButton } from './AiDescribe'

// what the quick editor opens: an existing product, or a new one (pre-ticked in the grid's collection)
export type QuickTarget = { product?: Product; collection?: string }

// button drawn inside the Puck canvas; the overlay portal lets the click reach it instead of selecting the block
export function QuickButton({ label, className, onClick }: { label: string; className: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className={className}
      ref={(el) => registerOverlayPortal(el, { disableDrag: true })}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onClick()
      }}
    >
      {label}
    </button>
  )
}

type Form = { name: string; options: Option[]; variants: Row[]; modelUrl: string; imageUrl: string; description: string; status: ProductStatus; collectionIds: string[] }

function toForm(target: QuickTarget, collections: Collection[]): Form {
  const p = target.product
  const preset = collections.find((c) => c.slug === target.collection)
  return {
    name: p?.name ?? '',
    options: p?.options.map((o) => ({ name: o.name, values: o.values.map((v) => v.value) })) ?? [],
    variants: p?.variants.length
      ? p.variants.map((v) => ({ id: v.id, sku: v.sku ?? '', price: v.price, compareAtPrice: v.compareAtPrice ?? '', stock: String(v.stock), optionValues: v.optionValues }))
      : [{ ...blankRow(), stock: '10' }],
    imageUrl: p?.images[0]?.url ?? '',
    modelUrl: p?.modelUrl ?? '',
    description: p?.description ?? '',
    status: p?.status ?? 'ACTIVE',
    collectionIds: p ? p.collections.map((c) => c.collection.id) : preset ? [preset.id] : [],
  }
}

// Quick product editor inside the page builder: the common fields only; options and metafields stay on the product page.
export function QuickProductDialog({ slug, token, target, collections, notify, onClose, onSaved }: {
  slug: string
  token: string
  target: QuickTarget
  collections: Collection[]
  notify: (message: string) => void
  onClose: () => void
  onSaved: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState(() => toForm(target, collections))
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))
  const p = target.product
  // no options: one price row here; with options the VariantsEditor table has a row per variant
  const single = form.options.length === 0
  const setFirst = (key: 'price' | 'compareAtPrice' | 'stock', value: string) =>
    setForm((f) => ({ ...f, variants: f.variants.map((r, j) => (j === 0 ? { ...r, [key]: value } : r)) }))

  useEffect(() => ref.current?.showModal(), [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const images = [form.imageUrl.trim(), ...(p?.images.slice(1).map((i) => i.url) ?? [])].filter(Boolean).map((url) => ({ url }))
    const body = {
      name: form.name,
      description: form.description,
      status: form.status,
      collectionIds: form.collectionIds,
      images,
      modelUrl: form.modelUrl.trim() || null,
      options: form.options.filter((o) => o.name.trim() && o.values.length > 0),
      variants: form.variants.map((r) => ({
        id: r.id,
        sku: r.sku,
        price: r.price.trim(),
        compareAtPrice: r.compareAtPrice.trim() || null,
        stock: Number(r.stock) || 0,
        optionValues: r.optionValues,
      })),
    }
    try {
      await apiRequest(p ? `/stores/${slug}/products/${p.id}` : `/stores/${slug}/products`, {
        method: p ? 'PATCH' : 'POST',
        token,
        body: JSON.stringify(body),
      })
      notify(t('Product saved'))
      onSaved()
      onClose()
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} className="quick-product" onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <h2>{p ? t('Edit product') : t('Add product')}</h2>
        <label>
          {t('Title')}
          <input value={form.name} onChange={(e) => set('name', e.target.value)} required autoFocus />
        </label>
        {single ? (
          <div className="inline-form">
            <label>
              {t('Price')}
              <input type="number" min="0" step="any" value={form.variants[0].price} onChange={(e) => setFirst('price', e.target.value)} required />
            </label>
            <label>
              {t('Compare-at price')}
              <input type="number" min="0" step="any" value={form.variants[0].compareAtPrice} onChange={(e) => setFirst('compareAtPrice', e.target.value)} />
            </label>
            <label>
              {t('Stock')}
              <input type="number" min="0" value={form.variants[0].stock} onChange={(e) => setFirst('stock', e.target.value)} />
            </label>
          </div>
        ) : null}
        <VariantsEditor options={form.options} variants={form.variants} onChange={(options, variants) => setForm((f) => ({ ...f, options, variants }))} />
        <label>
          {t('Image')}
          <div className="inline-form">
            <input value={form.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} placeholder="https://..." />
            <UploadButton slug={slug} token={token} onUploaded={(url) => set('imageUrl', url)} onError={notify} />
          </div>
        </label>
        {form.imageUrl ? <img className="quick-product-image" src={form.imageUrl} alt="" /> : null}
        <ModelField slug={slug} token={token} value={form.modelUrl} onChange={(url) => set('modelUrl', url)} notify={notify} />
        <label htmlFor="product-description">
          <span className="label-row">
            {t('Description')}
            <AiDescribeButton
              slug={slug}
              token={token}
              name={form.name}
              collections={collections.filter((c) => form.collectionIds.includes(c.id)).map((c) => c.name)}
              price={form.variants[0].price}
              onText={(text) => set('description', text)}
              notify={notify}
            />
          </span>
          <textarea id="product-description" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </label>
        {collections.length > 0 ? (
          <fieldset className="quick-product-collections">
            <legend>{t('Collections')}</legend>
            {collections.map((c) => (
              <label key={c.id} className="check-row">
                <input
                  type="checkbox"
                  checked={form.collectionIds.includes(c.id)}
                  onChange={(e) => set('collectionIds', e.target.checked ? [...form.collectionIds, c.id] : form.collectionIds.filter((id) => id !== c.id))}
                />
                {c.name}
              </label>
            ))}
          </fieldset>
        ) : null}
        <label className="check-row">
          <input type="checkbox" checked={form.status === 'ACTIVE'} onChange={(e) => set('status', e.target.checked ? 'ACTIVE' : 'DRAFT')} />
          {t('Show on the store (Active)')}
        </label>
        <div className="row-actions">
          {p ? (
            <a className="btn secondary" href={`#/products/${p.id}`} target="_blank" rel="noreferrer">
              {t('Open full editor')}
            </a>
          ) : null}
          <span style={{ flex: 1 }} />
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            {t('Cancel')}
          </button>
          <button type="submit" disabled={busy}>
            {busy ? t('Saving...') : t('Save')}
          </button>
        </div>
      </form>
    </dialog>
  )
}
