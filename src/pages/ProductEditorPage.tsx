import { useEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatMoney } from '../lib/format'
import { t } from '../lib/i18n'
import { UploadButton } from '../lib/upload'
import type { Collection, MetafieldDefinition, PageProps, Product, ProductCategory, ProductStatus } from '../lib/types'

type Row = {
  id?: string
  sku: string
  price: string
  compareAtPrice: string
  stock: string
  optionValues: Record<string, string>
}
type Option = { name: string; values: string[] }
type Form = {
  name: string
  description: string
  vendor: string
  weight: string
  tags: string
  seoTitle: string
  seoDescription: string
  status: ProductStatus
  categorySlug: string
  collectionIds: string[]
  images: Array<{ url: string; alt: string }>
  options: Option[]
  variants: Row[]
  metafields: Record<string, string | number | boolean>
}

const blankRow = (): Row => ({ sku: '', price: '', compareAtPrice: '', stock: '0', optionValues: {} })
const emptyForm: Form = {
  name: '',
  description: '',
  vendor: '',
  weight: '500',
  tags: '',
  seoTitle: '',
  seoDescription: '',
  status: 'DRAFT',
  categorySlug: '',
  collectionIds: [],
  images: [],
  options: [],
  variants: [blankRow()],
  metafields: {},
}

function toForm(p: Product): Form {
  return {
    name: p.name,
    description: p.description ?? '',
    vendor: p.vendor ?? '',
    weight: String(p.weight),
    tags: p.tags.join(', '),
    seoTitle: p.seoTitle ?? '',
    seoDescription: p.seoDescription ?? '',
    status: p.status,
    categorySlug: p.category?.slug ?? '',
    collectionIds: p.collections.map((c) => c.collection.id),
    images: p.images.map((i) => ({ url: i.url, alt: i.alt ?? '' })),
    options: p.options.map((o) => ({ name: o.name, values: o.values.map((v) => v.value) })),
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku ?? '',
      price: v.price,
      compareAtPrice: v.compareAtPrice ?? '',
      stock: String(v.stock),
      optionValues: v.optionValues,
    })),
    metafields: p.metafields ?? {},
  }
}

// only keys that still have a definition: the API rejects unknown keys
function toBody(f: Form, fields: MetafieldDefinition[]) {
  return {
    name: f.name,
    description: f.description,
    vendor: f.vendor,
    weight: Number(f.weight),
    tags: f.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
    seoTitle: f.seoTitle,
    seoDescription: f.seoDescription,
    status: f.status,
    categorySlug: f.categorySlug || null,
    collectionIds: f.collectionIds,
    images: f.images.filter((i) => i.url.trim()).map((i) => ({ url: i.url.trim(), alt: i.alt })),
    options: f.options.filter((o) => o.name.trim() && o.values.length > 0),
    variants: f.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      price: v.price.trim(),
      compareAtPrice: v.compareAtPrice.trim() || null,
      stock: Number(v.stock),
      optionValues: v.optionValues,
    })),
    metafields: Object.fromEntries(fields.map((d) => [d.key, f.metafields[d.key] ?? null])),
  }
}

// One variant per combination of option values. Rows whose combination survives keep their
// id/price/stock; new combinations start from the first row's price.
function rebuildVariants(options: Option[], old: Row[]): Row[] {
  const usable = options.filter((o) => o.name.trim() && o.values.length > 0)
  if (usable.length === 0) return [old[0] ?? blankRow()].map((r) => ({ ...r, optionValues: {} }))
  let combos: Array<Record<string, string>> = [{}]
  for (const option of usable) {
    combos = combos.flatMap((c) => option.values.map((value) => ({ ...c, [option.name]: value })))
  }
  const key = (c: Record<string, string>) => JSON.stringify(usable.map((o) => c[o.name]))
  const byKey = new Map(old.map((r) => [key(r.optionValues), r]))
  return combos.map((combo) => {
    const found = byKey.get(key(combo))
    return found
      ? { ...found, optionValues: combo }
      : { ...blankRow(), price: old[0]?.price ?? '', optionValues: combo }
  })
}

export function ProductEditorPage({ store, token, notify, param }: PageProps) {
  const isNew = !param || param === 'new'
  const base = `/stores/${store.slug}`
  const [form, setForm] = useState<Form>(emptyForm)
  const [valueDraft, setValueDraft] = useState<string[]>([])
  const [imageUrl, setImageUrl] = useState('')
  const [newCollection, setNewCollection] = useState('')

  const productQuery = useQuery<Product | null>(
    ['product', store.slug, param],
    () => apiRequest(`${base}/products/${param}`, { token }),
    { enabled: !isNew, initialData: null },
  )
  const categoriesQuery = useQuery<ProductCategory[]>(['categories'], () => apiRequest('/catalog/categories'), {
    initialData: [],
  })
  const collectionsQuery = useQuery<Collection[]>(
    ['collections', store.slug],
    () => apiRequest(`${base}/collections`),
    { initialData: [] },
  )

  const fieldsQuery = useQuery<MetafieldDefinition[]>(['metafields', store.slug], () => apiRequest(`${base}/metafields`), {
    initialData: [],
  })

  useEffect(() => {
    if (productQuery.data) setForm(toForm(productQuery.data))
  }, [productQuery.data])

  const saveMutation = useMutation<Form, Product>(
    (input) =>
      apiRequest(isNew ? `${base}/products` : `${base}/products/${param}`, {
        method: isNew ? 'POST' : 'PATCH',
        token,
        body: JSON.stringify(toBody(input, fieldsQuery.data)),
      }),
    {
      onSuccess: (product) => {
        notify(t('Product saved'))
        if (isNew) location.hash = `#/products/${product.id}`
        else productQuery.setData(product)
      },
      onError: notify,
    },
  )
  const deleteMutation = useMutation<void, unknown>(
    () => apiRequest(`${base}/products/${param}`, { method: 'DELETE', token }),
    {
      onSuccess: () => {
        notify(t('Product deleted'))
        location.hash = '#/products'
      },
      onError: notify,
    },
  )
  const collectionMutation = useMutation<string, Collection>(
    (name) => apiRequest(`${base}/collections`, { method: 'POST', token, body: JSON.stringify({ name }) }),
    {
      onSuccess: async (c) => {
        setNewCollection('')
        setForm((f) => ({ ...f, collectionIds: [...f.collectionIds, c.id] }))
        await collectionsQuery.refetch()
      },
      onError: notify,
    },
  )

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))
  const setOptions = (options: Option[]) =>
    setForm((f) => ({ ...f, options, variants: rebuildVariants(options, f.variants) }))
  const setRow = (index: number, patch: Partial<Row>) =>
    setForm((f) => ({ ...f, variants: f.variants.map((r, i) => (i === index ? { ...r, ...patch } : r)) }))

  function addValue(index: number) {
    const value = (valueDraft[index] ?? '').trim()
    if (!value || form.options[index].values.includes(value)) return
    setOptions(form.options.map((o, i) => (i === index ? { ...o, values: [...o.values, value] } : o)))
    setValueDraft((d) => d.map((v, i) => (i === index ? '' : v)))
  }
  function onValueKey(event: KeyboardEvent, index: number) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      addValue(index)
    }
  }
  function moveImage(index: number, delta: number) {
    const images = [...form.images]
    const [item] = images.splice(index, 1)
    images.splice(index + delta, 0, item)
    set('images', images)
  }

  const single = form.options.length === 0
  const busy = saveMutation.isPending || deleteMutation.isPending
  const title = form.name || (isNew ? t('Add product') : t('Product'))
  const preview = (form.seoTitle || form.name || t('Page title')).slice(0, 70)

  if (!isNew && productQuery.error) {
    return <div className="notice">{productQuery.error}</div>
  }

  return (
    <section className="page">
      <div className="page-header">
        <div className="breadcrumb">
          <a href="#/products">← {t('Products')}</a>
          <h2>{title}</h2>
          <span className={form.status === 'ACTIVE' ? 'badge success' : 'badge'}>
            {form.status === 'ACTIVE' ? t('Active') : t('Draft')}
          </span>
        </div>
        <div className="actions">
          {!isNew ? (
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => confirm(t('Delete this product?')) && deleteMutation.mutate().catch(() => undefined)}
            >
              {t('Delete')}
            </button>
          ) : null}
          <button type="button" disabled={busy} onClick={() => saveMutation.mutate(form).catch(() => undefined)}>
            {saveMutation.isPending ? t('Saving...') : t('Save')}
          </button>
        </div>
      </div>

      <div className="editor-grid">
        <div className="editor-main">
          <div className="panel form-grid">
            <label>
              {t('Title')}
              <input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('Short sleeve t-shirt')} />
            </label>
            <label>
              {t('Description')}
              <textarea value={form.description} onChange={(e) => set('description', e.target.value)} />
            </label>
          </div>

          <div className="panel form-grid">
            <h3 className="card-title">{t('Media')}</h3>
            {form.images.length > 0 ? (
              <div className="media-list">
                {form.images.map((image, index) => (
                  <div className="media-row" key={index}>
                    <img className="thumb lg" src={image.url} alt={image.alt} />
                    <div className="form-grid">
                      <input
                        value={image.url}
                        aria-label={t('Image URL')}
                        onChange={(e) =>
                          set('images', form.images.map((x, i) => (i === index ? { ...x, url: e.target.value } : x)))
                        }
                      />
                      <input
                        value={image.alt}
                        placeholder={t('Alt text')}
                        aria-label={t('Alt text')}
                        onChange={(e) =>
                          set('images', form.images.map((x, i) => (i === index ? { ...x, alt: e.target.value } : x)))
                        }
                      />
                    </div>
                    <div className="row-actions">
                      <button type="button" className="secondary" disabled={index === 0} onClick={() => moveImage(index, -1)}>
                        ↑
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={index === form.images.length - 1}
                        onClick={() => moveImage(index, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => set('images', form.images.filter((_, i) => i !== index))}
                      >
                        {t('Remove')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="inline-form">
              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder={t('https://… image URL')}
                aria-label={t('New image URL')}
              />
              <button
                type="button"
                className="secondary"
                disabled={!imageUrl.trim()}
                onClick={() => {
                  set('images', [...form.images, { url: imageUrl.trim(), alt: '' }])
                  setImageUrl('')
                }}
              >
                {t('Add image')}
              </button>
              <UploadButton slug={store.slug} token={token} onUploaded={(url) => set('images', [...form.images, { url, alt: '' }])} onError={notify} />
            </div>
            <span className="muted">{t('The first image is the cover.')}</span>
          </div>

          {single ? (
            <div className="panel form-grid">
              <h3 className="card-title">{t('Pricing & inventory')}</h3>
              <div className="two-col">
                <label>
                  {t('Price ({currency})', { currency: store.currency })}
                  <input inputMode="decimal" value={form.variants[0].price} onChange={(e) => setRow(0, { price: e.target.value })} />
                </label>
                <label>
                  {t('Compare-at price')}
                  <input
                    inputMode="decimal"
                    value={form.variants[0].compareAtPrice}
                    onChange={(e) => setRow(0, { compareAtPrice: e.target.value })}
                  />
                </label>
                <label>
                  SKU
                  <input value={form.variants[0].sku} onChange={(e) => setRow(0, { sku: e.target.value })} />
                </label>
                <label>
                  {t('Quantity')}
                  <input inputMode="numeric" value={form.variants[0].stock} onChange={(e) => setRow(0, { stock: e.target.value })} />
                </label>
              </div>
            </div>
          ) : null}

          <div className="panel form-grid">
            <h3 className="card-title">{t('Variants')}</h3>
            {form.options.map((option, index) => (
              <div className="option-card" key={index}>
                <div className="inline-form">
                  <input
                    value={option.name}
                    placeholder={t('Option name (Size, Color…)')}
                    aria-label={t('Option name')}
                    onChange={(e) => setOptions(form.options.map((o, i) => (i === index ? { ...o, name: e.target.value } : o)))}
                  />
                  <button type="button" className="danger" onClick={() => setOptions(form.options.filter((_, i) => i !== index))}>
                    {t('Remove')}
                  </button>
                </div>
                <div className="chips">
                  {option.values.map((value) => (
                    <span className="chip" key={value}>
                      {value}
                      <button
                        type="button"
                        aria-label={t('Remove {value}', { value })}
                        onClick={() =>
                          setOptions(
                            form.options.map((o, i) =>
                              i === index ? { ...o, values: o.values.filter((v) => v !== value) } : o,
                            ),
                          )
                        }
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    className="chip-input"
                    value={valueDraft[index] ?? ''}
                    placeholder={t('Add value, press Enter')}
                    aria-label={t('Option value')}
                    onChange={(e) => setValueDraft((d) => Object.assign([...d], { [index]: e.target.value }))}
                    onKeyDown={(e) => onValueKey(e, index)}
                    onBlur={() => addValue(index)}
                  />
                </div>
              </div>
            ))}
            {form.options.length < 3 ? (
              <button
                type="button"
                className="secondary fit"
                onClick={() => {
                  // the single "Default" row has no option values; the first real option rebuilds it
                  setOptions([...form.options, { name: '', values: [] }])
                }}
              >
                + {t('Add option')}
              </button>
            ) : null}
            {!single ? (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('Variant')}</th>
                    <th>{t('Price')}</th>
                    <th>{t('Compare-at')}</th>
                    <th>{t('Quantity')}</th>
                    <th>SKU</th>
                  </tr>
                </thead>
                <tbody>
                  {form.variants.map((row, index) => (
                    <tr key={Object.values(row.optionValues).join('/') || index}>
                      <td>{Object.values(row.optionValues).join(' / ') || t('Default')}</td>
                      <td>
                        <input inputMode="decimal" value={row.price} aria-label={t('Variant price')} onChange={(e) => setRow(index, { price: e.target.value })} />
                      </td>
                      <td>
                        <input
                          inputMode="decimal"
                          value={row.compareAtPrice}
                          aria-label={t('Variant compare-at price')}
                          onChange={(e) => setRow(index, { compareAtPrice: e.target.value })}
                        />
                      </td>
                      <td>
                        <input inputMode="numeric" value={row.stock} aria-label={t('Variant quantity')} onChange={(e) => setRow(index, { stock: e.target.value })} />
                      </td>
                      <td>
                        <input value={row.sku} aria-label={t('Variant SKU')} onChange={(e) => setRow(index, { sku: e.target.value })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <span className="muted">{t('Add options like size or color to create variants with their own price and stock.')}</span>
            )}
          </div>

          {fieldsQuery.data.length > 0 ? (
            <div className="panel form-grid">
              <h3 className="card-title">{t('Metafields')}</h3>
              {fieldsQuery.data.map((field) => {
                const value = form.metafields[field.key]
                const setValue = (v: string | boolean) => set('metafields', { ...form.metafields, [field.key]: v })
                return field.type === 'BOOLEAN' ? (
                  <label className="check-row" key={field.id}>
                    <input type="checkbox" checked={value === true} onChange={(e) => setValue(e.target.checked)} />
                    <span>{field.name}</span>
                  </label>
                ) : (
                  <label key={field.id}>
                    {field.name}
                    <input
                      type={field.type === 'NUMBER' ? 'number' : field.type === 'DATE' ? 'date' : 'text'}
                      step="any"
                      value={value === undefined || value === null ? '' : String(value)}
                      onChange={(e) => setValue(e.target.value)}
                    />
                  </label>
                )
              })}
            </div>
          ) : null}

          <div className="panel form-grid">
            <h3 className="card-title">{t('Search engine listing')}</h3>
            <div className="seo-preview">
              <span className="seo-url">
                {(store.domains.find((d) => d.isPrimary)?.hostname ?? store.slug)} › {t('products')}
              </span>
              <strong>{preview}</strong>
              <span>{(form.seoDescription || form.description || t('Description')).slice(0, 160)}</span>
            </div>
            <label>
              {t('Page title')}
              <input value={form.seoTitle} onChange={(e) => set('seoTitle', e.target.value)} />
            </label>
            <label>
              {t('Meta description')}
              <textarea value={form.seoDescription} onChange={(e) => set('seoDescription', e.target.value)} />
            </label>
          </div>
        </div>

        <aside className="editor-side">
          <div className="panel form-grid">
            <label>
              {t('Status')}
              <select value={form.status} onChange={(e) => set('status', e.target.value as ProductStatus)}>
                <option value="ACTIVE">{t('Active')}</option>
                <option value="DRAFT">{t('Draft')}</option>
              </select>
            </label>
          </div>
          <div className="panel form-grid">
            <h3 className="card-title">{t('Product organization')}</h3>
            <label>
              {t('Category')}
              <select value={form.categorySlug} onChange={(e) => set('categorySlug', e.target.value)}>
                <option value="">{t('Uncategorized')}</option>
                {categoriesQuery.data.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Vendor')}
              <input value={form.vendor} onChange={(e) => set('vendor', e.target.value)} />
            </label>
            <label>
              {t('Weight (g)')}
              <input type="number" min="1" max="50000" step="1" required value={form.weight} onChange={(e) => set('weight', e.target.value)} />
            </label>
            <label>
              {t('Tags')}
              <input value={form.tags} onChange={(e) => set('tags', e.target.value)} placeholder={t('summer, cotton')} />
            </label>
          </div>
          <div className="panel form-grid">
            <h3 className="card-title">{t('Collections')}</h3>
            <div className="check-list">
              {collectionsQuery.data.map((c) => (
                <label className="check-row" key={c.id}>
                  <input
                    type="checkbox"
                    checked={form.collectionIds.includes(c.id)}
                    onChange={(e) =>
                      set('collectionIds', e.target.checked ? [...form.collectionIds, c.id] : form.collectionIds.filter((id) => id !== c.id))
                    }
                  />
                  <span>{c.name}</span>
                </label>
              ))}
              {collectionsQuery.data.length === 0 ? <span className="muted">{t('No collections yet.')}</span> : null}
            </div>
            <div className="inline-form">
              <input value={newCollection} onChange={(e) => setNewCollection(e.target.value)} placeholder={t('New collection')} aria-label={t('New collection')} />
              <button
                type="button"
                className="secondary"
                disabled={collectionMutation.isPending || !newCollection.trim()}
                onClick={() => collectionMutation.mutate(newCollection).catch(() => undefined)}
              >
                {t('Add')}
              </button>
            </div>
          </div>
          {form.variants[0]?.price ? (
            <div className="panel muted">
              {t('From {price}', { price: formatMoney(Math.min(...form.variants.map((v) => Number(v.price) || 0)), store.currency) })}
            </div>
          ) : null}
        </aside>
      </div>
    </section>
  )
}
