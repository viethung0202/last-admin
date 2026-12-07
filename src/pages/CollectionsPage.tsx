import { useState } from 'react'
import type { FormEvent } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import type { Collection, MetafieldDefinition, MetafieldValues, PageProps, Product } from '../lib/types'
import { CustomFieldInput } from '../components/CustomFieldInput'
import { shareUrl } from '../components/ShareLink'
import { Share2 } from 'lucide-react'

export function CollectionsPage({ store, token, notify }: PageProps) {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  // collection metafields (Settings → Custom data → Collections) being edited
  const [fields, setFields] = useState<{ id: string; values: MetafieldValues } | null>(null)
  // products of one collection being picked: ticked ids + the search box
  const [picking, setPicking] = useState<{ id: string; ids: string[]; q: string } | null>(null)
  const base = `/stores/${store.slug}/collections`

  const collectionsQuery = useQuery<Collection[]>(
    ['collections', store.slug],
    () => apiRequest(base),
    { initialData: [] },
  )

  const saveMutation = useMutation<{ id?: string; name: string }, Collection>(
    (input) =>
      apiRequest(input.id ? `${base}/${input.id}` : base, {
        method: input.id ? 'PATCH' : 'POST',
        token,
        body: JSON.stringify({ name: input.name }),
      }),
    {
      onSuccess: async (collection, input) => {
        notify(
          input.id
            ? t('Renamed to {name}', { name: collection.name })
            : t('Collection {name} created', { name: collection.name }),
        )
        setName('')
        setEditing(null)
        await collectionsQuery.refetch()
      },
      onError: notify,
    },
  )

  const defsQuery = useQuery<MetafieldDefinition[]>(['metafields', store.slug, 'COLLECTION'], () => apiRequest(`/stores/${store.slug}/metafields?owner=COLLECTION`), { initialData: [] })
  const fieldsMutation = useMutation<{ id: string; values: MetafieldValues }, Collection>(
    ({ id, values }) =>
      apiRequest(`${base}/${id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ metafields: Object.fromEntries(defsQuery.data.map((d) => [d.key, values[d.key] ?? null])) }),
      }),
    {
      onSuccess: async () => {
        notify(t('Fields saved'))
        setFields(null)
        await collectionsQuery.refetch()
      },
      onError: notify,
    },
  )

  const productsQuery = useQuery<Product[]>(['products', store.slug], () => apiRequest(`/stores/${store.slug}/products`, { token }), { initialData: [] })
  const productsMutation = useMutation<{ id: string; ids: string[] }, Collection>(
    ({ id, ids }) => apiRequest(`${base}/${id}`, { method: 'PATCH', token, body: JSON.stringify({ productIds: ids }) }),
    {
      onSuccess: async (collection) => {
        notify(t('{name}: {count} products', { name: collection.name, count: collection._count?.products ?? 0 }))
        setPicking(null)
        await Promise.all([collectionsQuery.refetch(), productsQuery.refetch()])
      },
      onError: notify,
    },
  )
  const inCollection = (id: string) => productsQuery.data.filter((p) => p.collections.some((c) => c.collection.id === id)).map((p) => p.id)

  const deleteMutation = useMutation<string, { deleted: boolean }>(
    (id) => apiRequest(`${base}/${id}`, { method: 'DELETE', token }),
    {
      onSuccess: async () => {
        notify(t('Collection deleted'))
        await collectionsQuery.refetch()
      },
      onError: notify,
    },
  )

  function create(event: FormEvent) {
    event.preventDefault()
    saveMutation.mutate({ name }).catch(() => undefined)
  }

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">{t('Collections')}</p>
          <h2>{collectionsQuery.isLoading && collectionsQuery.data.length === 0 ? t('Collections') : t('{count} collections', { count: collectionsQuery.data.length })}</h2>
        </div>
      </div>
      <form onSubmit={create} className="inline-form">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('New collection name')} />
        <button type="submit" disabled={saveMutation.isPending || !name.trim()}>
          {t('Add')}
        </button>
      </form>
      <div className="table">
        {collectionsQuery.data.map((collection) => (
          <article className="product-row collection-row" key={collection.id}>
            <div>
              {editing?.id === collection.id ? (
                <input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              ) : (
                <strong>{collection.name}</strong>
              )}
              <small>/{collection.slug}</small>
            </div>
            <span>{t('{count} products', { count: collection._count?.products ?? 0 })}</span>
            <div className="row-actions">
              {editing?.id === collection.id ? (
                <>
                  <button
                    type="button"
                    disabled={saveMutation.isPending}
                    onClick={() => saveMutation.mutate(editing).catch(() => undefined)}
                  >
                    {t('Save')}
                  </button>
                  <button type="button" className="secondary" onClick={() => setEditing(null)}>
                    {t('Cancel')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setEditing({ id: collection.id, name: collection.name })}
                  >
                    {t('Rename')}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setPicking(picking?.id === collection.id ? null : { id: collection.id, ids: inCollection(collection.id), q: '' })}
                  >
                    {t('Products')}
                  </button>
                  <button
                    type="button"
                    className="secondary icon-btn"
                    title={t('Copy the share link for Facebook, Zalo')}
                    aria-label={t('Copy the share link for Facebook, Zalo')}
                    onClick={() =>
                      navigator.clipboard.writeText(shareUrl(store.slug, `collections/${encodeURIComponent(collection.slug)}`)).then(
                        () => notify(t('Share link copied')),
                        () => notify(shareUrl(store.slug, `collections/${encodeURIComponent(collection.slug)}`)),
                      )
                    }
                  >
                    <Share2 size={16} aria-hidden />
                  </button>
                  {defsQuery.data.length > 0 ? (
                    <button type="button" className="secondary" onClick={() => setFields(fields?.id === collection.id ? null : { id: collection.id, values: collection.metafields ?? {} })}>
                      {t('Fields')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="danger"
                    onClick={() => {
                      if (confirm(t('Delete {name}? Products are kept.', { name: collection.name }))) {
                        deleteMutation.mutate(collection.id).catch(() => undefined)
                      }
                    }}
                  >
                    {t('Delete')}
                  </button>
                </>
              )}
            </div>
            {picking?.id === collection.id ? (
              <form
                className="collection-products"
                onSubmit={(event) => {
                  event.preventDefault()
                  productsMutation.mutate(picking).catch(() => undefined)
                }}
              >
                <input type="search" value={picking.q} onChange={(e) => setPicking({ ...picking, q: e.target.value })} placeholder={t('Search products')} aria-label={t('Search products')} />
                <div className="pick-list">
                  {productsQuery.data
                    .filter((p) => p.name.toLowerCase().includes(picking.q.trim().toLowerCase()))
                    .map((p) => (
                      <label key={p.id}>
                        <input
                          type="checkbox"
                          checked={picking.ids.includes(p.id)}
                          onChange={(e) => setPicking({ ...picking, ids: e.target.checked ? [...picking.ids, p.id] : picking.ids.filter((x) => x !== p.id) })}
                        />
                        {p.images[0] ? <img src={p.images[0].url} alt="" /> : <span className="pick-thumb" />}
                        <span>{p.name}</span>
                        {p.status === 'DRAFT' ? <small>{t('Draft')}</small> : null}
                      </label>
                    ))}
                  {productsQuery.data.length === 0 ? <div className="empty">{t('No products yet.')}</div> : null}
                </div>
                <div className="row-actions">
                  <span>{t('{count} selected', { count: picking.ids.length })}</span>
                  <button type="button" className="secondary" onClick={() => setPicking(null)}>
                    {t('Cancel')}
                  </button>
                  <button type="submit" disabled={productsMutation.isPending}>
                    {t('Save')}
                  </button>
                </div>
              </form>
            ) : null}
            {fields?.id === collection.id ? (
              <form
                className="form-grid collection-fields"
                onSubmit={(event) => {
                  event.preventDefault()
                  fieldsMutation.mutate(fields).catch(() => undefined)
                }}
              >
                {defsQuery.data.map((d) => (
                  <CustomFieldInput
                    key={d.id}
                    field={d}
                    value={fields.values[d.key]}
                    onChange={(v) => setFields({ ...fields, values: { ...fields.values, [d.key]: v } })}
                    slug={store.slug}
                    token={token}
                    notify={notify}
                  />
                ))}
                <button type="submit" disabled={fieldsMutation.isPending}>
                  {t('Save')}
                </button>
              </form>
            ) : null}
          </article>
        ))}
        {collectionsQuery.data.length === 0 && collectionsQuery.isLoading ? <div className="empty">{t('Loading...')}</div> : null}
        {collectionsQuery.data.length === 0 && !collectionsQuery.isLoading ? (
          <div className="empty">{t('No collections yet. Group products for the storefront here.')}</div>
        ) : null}
      </div>
    </section>
  )
}
