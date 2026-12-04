import { useMemo, useState } from "react"
import type { ComponentType, ReactNode } from "react"
import { blocksPlugin, FieldLabel, outlinePlugin, Puck } from '@puckeditor/core'
import { LayoutGrid, ListTree } from 'lucide-react'
import type { Config, Data } from '@puckeditor/core'
import '@puckeditor/core/puck.css'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate, formatMoney } from '../lib/format'
import type { Collection, PageDetail, PageProps, Product, TemplateDetail } from '../lib/types'
import type { InstalledApp } from '../builder/sections'
import { accentVars, createSections, pageRoot, TEMPLATE_SLUGS } from '../builder/sections'
import type { CustomField, MetaobjectType } from '../builder/sections'
import { AiSectionPanel } from '../builder/AiSection'
import { lang, t } from '../lib/i18n'
import { puckVi } from '../lib/vi/puck'
import { UploadButton } from '../lib/upload'

const puckDictionary = lang === 'vi' ? puckVi : undefined
// same-name plugins replace Puck's defaults: swaps its hammer / layers icons for ones that say what the panel holds
const PLUGINS = [
  blocksPlugin({ label: puckDictionary?.['plugin-blocks'] ?? 'Blocks', icon: <LayoutGrid /> }),
  outlinePlugin({ label: puckDictionary?.['plugin-outline'] ?? 'Outline', icon: <ListTree /> }),
]

const VIEWPORTS = [
  { width: 390, height: 'auto' as const, label: t('Mobile'), icon: 'Smartphone' as const },
  { width: 768, height: 'auto' as const, label: t('Tablet'), icon: 'Tablet' as const },
  { width: 1280, height: 'auto' as const, label: t('Desktop'), icon: 'Monitor' as const },
]

// sections.tsx is shared byte-for-byte with the storefront, so its English labels are translated here
type FieldMap = ReturnType<typeof createSections>[string]['fields']
type Upload = { slug: string; token: string; notify: (message: string) => void }

// image URL fields get an "Upload" button (only inside a store: uploads go to that store's folder)
function imageField(label: string, up: Upload) {
  return {
    type: 'custom',
    label,
    render: ({ value, onChange, readOnly }: { value?: string; onChange: (v: string) => void; readOnly?: boolean }) => (
      <FieldLabel label={label}>
        <div className="inline-form puck-image-field">
          <input value={value ?? ''} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} placeholder="https://..." />
          <UploadButton slug={up.slug} token={up.token} onUploaded={onChange} onError={up.notify} />
        </div>
      </FieldLabel>
    ),
  }
}

function translateFields(fields: FieldMap, up?: Upload): FieldMap {
  return Object.fromEntries(
    Object.entries(fields).map(([key, f]) => [
      key,
      up && key === 'imageUrl'
        ? imageField(t(f.label), up)
        : 'options' in f
          ? { ...f, label: t(f.label), options: f.options.map((o) => ({ ...o, label: t(o.label) })) }
          : { ...f, label: t(f.label) },
    ]),
  ) as FieldMap
}

function builderConfig(ctx: Parameters<typeof createSections>[0], accent?: string, up?: Upload): Config {
  const vars = accentVars(accent)
  const sections = createSections(ctx)
  return {
    components: Object.fromEntries(
      Object.entries(sections).map(([type, s]) => [
        type,
        { label: t(s.label), fields: translateFields(s.fields, up), defaultProps: s.defaultProps, render: s.render },
      ]),
    ),
    root: {
      fields: translateFields(pageRoot.fields),
      defaultProps: pageRoot.defaultProps,
      // preview with the Theme settings accent colour, like the storefront
      render: (props: { children: ReactNode; palette?: string; font?: string; puck?: { renderDropZone?: ComponentType<{ zone: string; disallow?: string[] }> } }) => {
        // cards only make sense inside Multicolumn: the page-level drop zone refuses them (editor only; Puck passes renderDropZone there)
        const Zone = props.puck?.renderDropZone
        const children = Zone ? <Zone zone="root:default-zone" disallow={['Card']} /> : props.children
        return (
          <div className={vars ? 'sf-root has-accent' : 'sf-root'} style={vars}>
            {pageRoot.render({ ...props, children })}
          </div>
        )
      },
    },
  } as Config
}

// Full-screen theme editor (Shopify "Customize"): drag sections, edit props, preview
// per viewport, save the draft, publish an immutable version, restore an old one.
export function PageEditorPage({ store, token, notify, param }: PageProps) {
  const base = `/stores/${store.slug}/pages/${param}`
  const [dirty, setDirty] = useState(false)
  // bumps when the draft is replaced from outside Puck (load/restore) so Puck remounts with it
  const [rev, setRev] = useState(0)

  const pageQuery = useQuery<PageDetail | null>(['page', param], () => apiRequest(base, { token }), { initialData: null })
  const productsQuery = useQuery<Product[]>(['products', store.slug], () => apiRequest(`/stores/${store.slug}/products`, { token }), {
    initialData: [],
  })
  const collectionsQuery = useQuery<Collection[]>(['collections', store.slug], () => apiRequest(`/stores/${store.slug}/collections`), {
    initialData: [],
  })

  // installed third-party apps: their blocks join the block list
  const appsQuery = useQuery<InstalledApp[]>(['apps', store.slug], () => apiRequest(`/stores/${store.slug}/apps`), { initialData: [] })
  // custom data for the Product metafields / Metaobjects blocks
  const metafieldsQuery = useQuery<CustomField[]>(['metafields', store.slug], () => apiRequest(`/stores/${store.slug}/metafields`), { initialData: [] })
  const collectionFieldsQuery = useQuery<CustomField[]>(['metafields', store.slug, 'COLLECTION'], () => apiRequest(`/stores/${store.slug}/metafields?owner=COLLECTION`), { initialData: [] })
  const metaobjectsQuery = useQuery<MetaobjectType[]>(['metaobjects', store.slug], () => apiRequest(`/stores/${store.slug}/metaobjects`), { initialData: [] })

  // product / collection templates preview with a sample: the first active product / a collection that has products
  const slug = pageQuery.data?.slug
  const config = useMemo(
    () => {
      const products = productsQuery.data.filter((p) => p.status === 'ACTIVE' && p.variants.length > 0)
      const current =
        slug === TEMPLATE_SLUGS.product ? { product: products[0] }
        : slug === TEMPLATE_SLUGS.collection ? { collection: collectionsQuery.data.find((c) => products.some((p) => p.collections.some((x) => x.collection.id === c.id))) ?? collectionsQuery.data[0] }
        : undefined
      return builderConfig({
        products,
        current,
        collections: collectionsQuery.data,
        money: (amount) => formatMoney(amount, store.currency),
        apps: appsQuery.data,
        shop: store.slug,
        t,
        metafields: metafieldsQuery.data,
        collectionMetafields: collectionFieldsQuery.data,
        metaobjects: metaobjectsQuery.data,
        editor: true,
      }, store.theme?.accent, { slug: store.slug, token, notify })
    },
    // notify is left out on purpose: a new function each render would remount Puck's config
    [slug, productsQuery.data, collectionsQuery.data, appsQuery.data, metafieldsQuery.data, collectionFieldsQuery.data, metaobjectsQuery.data, store.currency, store.slug, store.theme?.accent, token],
  )

  const onPage = (page: PageDetail, message: string) => {
    pageQuery.setData(page)
    setDirty(false)
    notify(message)
  }
  const saveMutation = useMutation<Data, PageDetail>(
    (data) => apiRequest(`${base}/draft`, { method: 'PUT', token, body: JSON.stringify({ data }) }),
    { onSuccess: (page) => onPage(page, t('Draft saved')), onError: notify },
  )
  // publish = save the current editor state, then snapshot it
  const publishMutation = useMutation<Data, PageDetail>(
    async (data) => {
      await apiRequest(`${base}/draft`, { method: 'PUT', token, body: JSON.stringify({ data }) })
      return apiRequest(`${base}/publish`, { method: 'POST', token })
    },
    { onSuccess: (page) => onPage(page, t('Published version {version}', { version: page.publishedVersion?.version ?? '' })), onError: notify },
  )
  const restoreMutation = useMutation<string, PageDetail>(
    (versionId) => apiRequest(`${base}/versions/${versionId}/restore`, { method: 'POST', token }),
    {
      onSuccess: (page) => {
        onPage(page, t('Version restored into the draft. Publish to make it live.'))
        setRev((r) => r + 1)
      },
      onError: notify,
    },
  )

  const page = pageQuery.data
  if (pageQuery.error) return <div className="notice">{pageQuery.error}</div>
  // wait for the apps too: Puck needs their block types before it reads a page that uses them
  if (!page || appsQuery.isLoading) return <div className="empty">{t('Loading editor...')}</div>

  const busy = saveMutation.isPending || publishMutation.isPending || restoreMutation.isPending

  return (
    <div className="builder-screen">
      <Puck
        key={`${page.id}-${rev}`}
        config={config}
        data={page.draft as Data}
        headerTitle={page.title}
        headerPath={page.slug === 'home' ? '/' : `/pages/${page.slug}`}
        viewports={VIEWPORTS}
        plugins={PLUGINS}
        dictionary={puckDictionary}
        height="100%"
        onChange={() => setDirty(true)}
        overrides={{
          fields: ({ children }) => (
            <>
              <AiSectionPanel slug={store.slug} token={token} notify={notify} />
              {children}
            </>
          ),
        }}
        renderHeaderActions={({ state }) => (
          <div className="builder-actions">
            <a className="builder-exit" href="#/pages">
              {t('← Exit')}
            </a>
            <span className={page.publishedVersion ? 'badge success' : 'badge'}>
              {page.publishedVersion ? t('Live v{version}', { version: page.publishedVersion.version }) : t('Not published')}
            </span>
            {dirty ? <span className="badge">{t('Unsaved changes')}</span> : null}
            <select
              aria-label={t('Version history')}
              value=""
              disabled={busy || page.versions.length === 0}
              onChange={(e) => {
                const v = page.versions.find((x) => x.id === e.target.value)
                if (v && (!dirty || confirm(t('Discard unsaved changes and restore this version?')))) {
                  restoreMutation.mutate(v.id).catch(() => undefined)
                }
              }}
            >
              <option value="">{t('History ({count})', { count: page.versions.length })}</option>
              {page.versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version} · {formatDate(v.createdAt)}
                </option>
              ))}
            </select>
            <button type="button" className="secondary" disabled={busy} onClick={() => saveMutation.mutate(state.data).catch(() => undefined)}>
              {t('Save draft')}
            </button>
            <button type="button" disabled={busy} onClick={() => publishMutation.mutate(state.data).catch(() => undefined)}>
              {t('Publish')}
            </button>
          </div>
        )}
      />
    </div>
  )
}

// Platform admin designs a template with the same editor; no store, so product/collection sections preview empty.
export function TemplateEditorPage({ token, notify, id }: { token: string; notify: (message: string) => void; id: string }) {
  const base = `/platform/templates/${id}`
  const [dirty, setDirty] = useState(false)
  const query = useQuery<TemplateDetail | null>(['template', id], () => apiRequest(base, { token }), { initialData: null })
  const config = useMemo(() => builderConfig({ products: [], collections: [], money: (amount) => formatMoney(amount, 'VND') }), [])
  const saveMutation = useMutation<{ data?: Data; published?: boolean }, TemplateDetail>(
    (input) => apiRequest(base, { method: 'PUT', token, body: JSON.stringify(input) }),
    {
      onSuccess: (saved, input) => {
        query.setData((current) => (current ? { ...current, ...saved, data: input.data ?? current.data } : current))
        setDirty(false)
        notify(input.published === undefined ? t('Template saved') : input.published ? t('Template published') : t('Template hidden'))
      },
      onError: notify,
    },
  )

  const tpl = query.data
  if (query.error) return <div className="notice">{query.error}</div>
  if (!tpl) return <div className="empty">{t('Loading editor...')}</div>

  return (
    <div className="builder-screen">
      <Puck
        config={config}
        data={tpl.data as Data}
        headerTitle={tpl.name}
        headerPath="template"
        viewports={VIEWPORTS}
        plugins={PLUGINS}
        dictionary={puckDictionary}
        height="100%"
        onChange={() => setDirty(true)}
        renderHeaderActions={({ state }) => (
          <div className="builder-actions">
            <a className="builder-exit" href="#/platform/templates">
              {t('← Exit')}
            </a>
            <span className={tpl.published ? 'badge success' : 'badge'}>{tpl.published ? t('Published') : t('Hidden')}</span>
            {dirty ? <span className="badge">{t('Unsaved changes')}</span> : null}
            <button type="button" className="secondary" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate({ data: state.data }).catch(() => undefined)}>
              {t('Save')}
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate({ data: state.data, published: !tpl.published }).catch(() => undefined)}
            >
              {tpl.published ? t('Save & hide') : t('Save & publish')}
            </button>
          </div>
        )}
      />
    </div>
  )
}
