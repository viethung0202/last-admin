import { useEffect, useState } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatMoney } from '../lib/format'
import { t } from '../lib/i18n'
import { AiDescribeButton } from '../builder/AiDescribe'
import { UploadButton } from '../lib/upload'
import { ModelField } from '../builder/ModelField'
import { ShareLink } from '../components/ShareLink'
import { CustomFieldInput } from '../components/CustomFieldInput'
import { VariantsEditor, blankRow } from '../components/VariantsEditor'
import type { Option, Row } from '../components/VariantsEditor'
import type { Collection, MetafieldDefinition, PageProps, Product, ProductCategory, ProductStatus } from '../lib/types'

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
  modelUrl: string
  options: Option[]
  variants: Row[]
  metafields: Record<string, string | number | boolean>
}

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
  modelUrl: '',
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
    modelUrl: p.modelUrl ?? '',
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
    modelUrl: f.modelUrl.trim() || null,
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

export function ProductEditorPage({ store, token, notify, param }: PageProps) {
  const isNew = !param || param === 'new'
  const base = `/stores/${store.slug}`
  const [form, setForm] = useState<Form>(emptyForm)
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
  const setRow = (index: number, patch: Partial<Row>) =>
    setForm((f) => ({ ...f, variants: f.variants.map((r, i) => (i === index ? { ...r, ...patch } : r)) }))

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
            <label htmlFor="product-description">
              <span className="label-row">
                {t('Description')}
                <AiDescribeButton
                  slug={store.slug}
                  token={token}
                  name={form.name}
                  collections={collectionsQuery.data.filter((c) => form.collectionIds.includes(c.id)).map((c) => c.name)}
                  price={form.variants[0]?.price}
                  onText={(text) => set('description', text)}
                  notify={notify}
                />
              </span>
              <textarea id="product-description" value={form.description} onChange={(e) => set('description', e.target.value)} />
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
            <ModelField slug={store.slug} token={token} value={form.modelUrl} onChange={(url) => set('modelUrl', url)} notify={notify} />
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
            <VariantsEditor options={form.options} variants={form.variants} onChange={(options, variants) => setForm((f) => ({ ...f, options, variants }))} sku />
          </div>

          {fieldsQuery.data.length > 0 ? (
            <div className="panel form-grid">
              <h3 className="card-title">{t('Metafields')}</h3>
              {fieldsQuery.data.map((field) => (
                <CustomFieldInput
                  key={field.id}
                  field={field}
                  value={form.metafields[field.key]}
                  onChange={(v) => set('metafields', { ...form.metafields, [field.key]: v })}
                  slug={store.slug}
                  token={token}
                  notify={notify}
                />
              ))}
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
            {!isNew ? (
              <ShareLink shop={store.slug} path={`products/${param}`} note={t('Uses the saved title, description and first photo. Only products with status Active can be shared.')} />
            ) : null}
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
