import { useMemo, useState } from "react"
import type { ComponentType, ReactNode } from "react"
import { blocksPlugin, createUsePuck, FieldLabel, outlinePlugin, Puck } from '@puckeditor/core'
import { LayoutGrid, LayoutTemplate, ListTree, Sparkles } from 'lucide-react'
import type { Config, Data } from '@puckeditor/core'
import '@puckeditor/core/puck.css'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate, formatMoney, storefrontUrl } from '../lib/format'
import type { Collection, PageDetail, PageProps, PageSummary, Product, TemplateDetail } from '../lib/types'
import type { InstalledApp } from '../builder/sections'
import { accentVars, createSections, LAYOUT_SLUGS, pageRoot, TEMPLATE_SLUGS } from '../builder/sections'
import type { CustomField, MetaobjectType } from '../builder/sections'
import { AiSectionPanel } from '../builder/AiSection'
import { AiChatPanel } from '../builder/AiChat'
import { LibraryPanel } from '../builder/Library'
import type { Saved } from '../builder/Library'
import { QuickButton, QuickProductDialog } from '../builder/QuickProduct'
import type { QuickTarget } from '../builder/QuickProduct'
import { ImageButton, ImagePickerDialog } from '../builder/ImagePicker'
import type { ImageTarget } from '../builder/ImagePicker'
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

// headings and short texts are typed straight on the canvas (sections only render these as children)
// (Banner's one-line `text` and button labels too; multi-line `text` is split into paragraphs, so it stays in the panel)
const INLINE = new Set(['title', 'heading', 'subtitle', 'buttonLabel', 'text:text'])
const inline = (key: string, type: string) => (type === 'text' || type === 'textarea') && (INLINE.has(key) || INLINE.has(`${key}:${type}`))

// nested = fields of a list item: those render through str(), so no inline editing there
function translateFields(fields: FieldMap, up?: Upload, nested = false): FieldMap {
  return Object.fromEntries(
    Object.entries(fields).map(([key, f]) => [
      key,
      up && /^(imageUrl|beforeUrl|afterUrl)$/.test(key)
        ? imageField(t(f.label), up)
        : f.type === 'array'
          ? { ...f, label: t(f.label), arrayFields: translateFields(f.arrayFields as FieldMap, up, true), getItemSummary: (item: unknown, i?: number) => t(f.getItemSummary?.(item, i) ?? '') }
          : f.type === 'object'
            ? { ...f, label: t(f.label), objectFields: translateFields(f.objectFields as FieldMap, up, true) }
          : 'options' in f
            ? { ...f, label: t(f.label), options: f.options.map((o) => ({ ...o, label: t(o.label) })) }
            : { ...f, label: t(f.label), ...(up && !nested && inline(key, f.type) ? { contentEditable: true } : {}) },
    ]),
  ) as FieldMap
}

const usePuck = createUsePuck()

// right panel of a selected product block: the products it shows, each one editable, plus "add"
function ProductsField({ products, onEdit }: { products: Product[]; onEdit: (target: QuickTarget) => void }) {
  const collection = usePuck((s) => s.selectedItem?.props.collection as string | undefined)
  const list = products.filter((p) => !collection || collection === 'all' || p.collections.some((c) => c.collection.slug === collection))
  return (
    <FieldLabel label={t('Products')}>
      <div className="puck-products">
        {list.map((p) => (
          <button key={p.id} type="button" className="puck-product" onClick={() => onEdit({ product: p })}>
            {p.images[0] ? <img src={p.images[0].url} alt="" /> : <span />}
            <span>{p.name}</span>
            <small>{p.status === 'ACTIVE' ? formatMoney(p.variants[0]?.price ?? 0) : t('Draft')}</small>
          </button>
        ))}
        <button type="button" className="secondary" onClick={() => onEdit({ collection })}>
          {t('+ Add product')}
        </button>
      </div>
    </FieldLabel>
  )
}

// left "Blocks" list in groups (Elementor-style); app blocks fall into Puck's "Other"
const CATEGORIES: Record<string, { title: string; components: string[] }> = {
  basics: { title: 'Basics', components: ['Hero', 'ImageWithText', 'RichText', 'Banner', 'Columns', 'Card', 'Gallery', 'Video', 'Map', 'Synced', 'Spacer'] },
  products: { title: 'Products', components: ['ProductGrid', 'CollectionList', 'Lookbook', 'ProductMain', 'CollectionMain', 'ProductMetafields', 'CollectionMetafields', 'Metaobjects'] },
  interactive: { title: 'Interactive', components: ['Slideshow', 'Tabs', 'FAQ', 'BeforeAfter', 'Stats', 'Countdown', 'Features', 'Testimonials', 'LogoList'] },
  threeD: { title: '3D', components: ['Model3D', 'Spline3D'] },
  layout: { title: 'Header & footer', components: ['SiteHeader', 'SiteFooter'] },
}

function builderConfig(ctx: Parameters<typeof createSections>[0], accent?: string, up?: Upload, extra: Record<string, FieldMap> = {}): Config {
  const vars = accentVars(accent)
  const sections = createSections(ctx)
  return {
    categories: Object.fromEntries(
      Object.entries(CATEGORIES).map(([key, c]) => [key, { title: t(c.title), components: c.components.filter((type) => sections[type]) }]),
    ),
    components: Object.fromEntries(
      Object.entries(sections).map(([type, s]) => [
        type,
        { label: t(s.label), fields: { ...translateFields(s.fields, up), ...extra[type] }, defaultProps: s.defaultProps, render: s.render },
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
  // product opened in the quick editor from the canvas
  const [quick, setQuick] = useState<QuickTarget | null>(null)
  // block image being replaced from the canvas
  const [image, setImage] = useState<ImageTarget | null>(null)

  const pagesQuery = useQuery<PageSummary[]>(['pages', store.slug], () => apiRequest(`/stores/${store.slug}/pages`, { token }), { initialData: [] })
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
  // Library "Saved blocks": also what Synced blocks show
  const savedQuery = useQuery<Saved[]>(['saved-blocks', store.slug], () => apiRequest(`/stores/${store.slug}/saved-blocks`, { token }), { initialData: [] })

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
        store: { name: store.name, logoUrl: store.theme?.logoUrl },
        t,
        metafields: metafieldsQuery.data,
        collectionMetafields: collectionFieldsQuery.data,
        metaobjects: metaobjectsQuery.data,
        savedBlocks: savedQuery.data,
        editor: true,
        imageTools: (blockId, prop, list) => <ImageButton blockId={blockId} prop={prop} list={list} onOpen={setImage} />,
        productTools: (product, collection) =>
          product ? (
            <QuickButton
              className="sec-quick-edit"
              label={`✎ ${t('Edit product')}`}
              onClick={() => setQuick({ product: productsQuery.data.find((x) => x.id === product.id) })}
            />
          ) : (
            <QuickButton className="sec-quick-add" label={t('+ Add product')} onClick={() => setQuick({ collection })} />
          ),
      }, store.theme?.accent, { slug: store.slug, token, notify }, {
        ProductGrid: {
          products: { type: 'custom', label: t('Products'), render: () => <ProductsField products={productsQuery.data} onEdit={setQuick} /> },
        } as unknown as FieldMap,
      })
    },
    // notify is left out on purpose: a new function each render would remount Puck's config
    [slug, productsQuery.data, collectionsQuery.data, appsQuery.data, metafieldsQuery.data, collectionFieldsQuery.data, metaobjectsQuery.data, savedQuery.data, store.currency, store.slug, store.name, store.theme?.logoUrl, store.theme?.accent, token],
  )

  // left rail: Blocks, Outline, then the AI assistant that edits this page from chat
  const plugins = useMemo(
    () => [
      ...PLUGINS,
      {
        name: 'library',
        label: t('Library'),
        icon: <LayoutTemplate />,
        render: () => <LibraryPanel slug={store.slug} token={token} config={config} notify={notify} saved={savedQuery} />,
      },
      {
        name: 'ai-chat',
        label: t('AI assistant'),
        icon: <Sparkles />,
        render: () => <AiChatPanel pageId={String(param)} slug={store.slug} token={token} config={config} />,
      },
    ],
    [param, store.slug, token, config],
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

  // where a shopper sees this page (templates: the sample product / collection the canvas previews)
  const sample = productsQuery.data.find((p) => p.status === 'ACTIVE' && p.variants.length > 0)
  const customerPath =
    page.slug === 'home' || page.slug === LAYOUT_SLUGS.header || page.slug === LAYOUT_SLUGS.footer ? ''
    : page.slug === TEMPLATE_SLUGS.product ? (sample ? `products/${sample.id}` : '')
    : page.slug === TEMPLATE_SLUGS.collection ? `collections/${collectionsQuery.data[0]?.slug ?? 'all'}`
    : `pages/${page.slug}`
  const busy = saveMutation.isPending || publishMutation.isPending || restoreMutation.isPending

  return (
    <div className="builder-screen embedded">
      {image ? (
        <ImagePickerDialog
          slug={store.slug}
          token={token}
          target={image}
          products={productsQuery.data}
          notify={notify}
          onClose={() => setImage(null)}
        />
      ) : null}
      {quick ? (
        <QuickProductDialog
          slug={store.slug}
          token={token}
          target={quick}
          collections={collectionsQuery.data}
          notify={notify}
          onClose={() => setQuick(null)}
          onSaved={() => productsQuery.refetch()}
        />
      ) : null}
      <Puck
        key={`${page.id}-${rev}`}
        config={config}
        data={page.draft as Data}
        headerTitle={page.title}
        headerPath={page.slug === 'home' ? '/' : page.slug === LAYOUT_SLUGS.header ? t('Header of every page') : page.slug === LAYOUT_SLUGS.footer ? t('Footer of every page') : `/pages/${page.slug}`}
        viewports={VIEWPORTS}
        plugins={plugins}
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
            <select
              aria-label={t('Page')}
              value={page.id}
              onChange={(e) => {
                if (!dirty || confirm(t('Leave without saving your changes?'))) location.hash = `#/pages/${e.target.value}`
              }}
            >
              {pagesQuery.data.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <a
              className="btn secondary"
              href={storefrontUrl(store, customerPath)}
              target="_blank"
              rel="noreferrer"
              title={t('Opens the store as a shopper sees it: the published version, not this draft')}
            >
              {t('View as customer')} ↗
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
