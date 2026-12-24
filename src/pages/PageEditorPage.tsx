import { isValidElement, useEffect, useMemo, useRef, useState } from "react"
import { ShoppingCart, AppWindow, Award, Box, Boxes, ChartColumn, CircleHelp, Columns3, Database, FileText, FolderOpen, GalleryHorizontal, Heading, Image, Images, LayoutList, LayoutPanelLeft, Link2, MapPin, Megaphone, Minus, MousePointerClick, MoveVertical, PanelBottom, PanelTop, PanelsTopLeft, Puzzle, Quote, Scale, Shapes, ShoppingBag, SquareStack, Tag, Timer, Type, Video } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from "react"
import { blocksPlugin, createUsePuck, FieldLabel, outlinePlugin, Puck } from '@puckeditor/core'
import { ExternalLink, Gauge, Palette, LayoutGrid, LayoutTemplate, ListTree, Save, Sparkles } from 'lucide-react'
import type { Config, Data, Overrides } from '@puckeditor/core'
import '@puckeditor/core/puck.css'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { ShareLink } from '../components/ShareLink'
import { formatDate, formatMoney, storefrontUrl } from '../lib/format'
import type { Collection, PageDetail, PageProps, PageSummary, Product, TemplateDetail } from '../lib/types'
import type { InstalledApp } from '../builder/sections'
import { accentVars, createSections, FONT_SIZES, LAYOUT_SLUGS, pageMeta, pageRoot, TEMPLATE_SLUGS } from '../builder/sections'
import type { CustomField, MetaobjectType, PageData } from '../builder/sections'
import { AiSectionPanel } from '../builder/AiSection'
import { PageReviewPanel } from '../builder/PageReview'
import { CanvasTextMenu } from '../builder/TextMenu'
import { BuilderTour, tourSeen } from '../builder/BuilderTour'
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
type LinkOption = { group: string; label: string; value: string }
// pick: opens the image dialog (product + sample photos); links: the pages / collections / products a link field offers
type Upload = { slug: string; token: string; notify: (message: string) => void; pick?: (target: ImageTarget) => void; links?: LinkOption[] }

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
          {up.pick && !readOnly ? (
            <button type="button" className="secondary" onClick={() => up.pick?.({ current: value ?? '', apply: onChange })}>
              {t('Choose…')}
            </button>
          ) : null}
        </div>
      </FieldLabel>
    ),
  }
}

// root brand colours: a picker plus the hex, and "clear" to go back to the palette's colour
function colorField(label: string) {
  return {
    type: 'custom',
    label,
    render: ({ value, onChange, readOnly }: { value?: string; onChange: (v: string) => void; readOnly?: boolean }) => (
      <FieldLabel label={label}>
        <div className="inline-form puck-color-field">
          <input type="color" value={/^#[0-9a-f]{6}$/i.test(value ?? '') ? value : '#ffffff'} disabled={readOnly} onChange={(e) => onChange(e.target.value)} />
          <input value={value ?? ''} readOnly={readOnly} onChange={(e) => onChange(e.target.value.trim())} placeholder={t('From palette')} maxLength={7} />
          {value ? <button type="button" className="ghost" onClick={() => onChange('')}>{t('Clear')}</button> : null}
        </div>
      </FieldLabel>
    ),
  }
}

// links: pick a page / collection / product (shoppers' URLs like #/collections/ca-phe), or paste any https:// link
const LINK_OK = /^(#\/|\/(?!\/)|https?:\/\/|mailto:)/i // = sections.tsx safeHref
function linkField(label: string, links: LinkOption[]) {
  const groups = [...new Set(links.map((l) => l.group))]
  return {
    type: 'custom',
    label,
    render: ({ value, onChange, readOnly }: { value?: string; onChange: (v: string) => void; readOnly?: boolean }) => (
      <FieldLabel label={label}>
        <div className="puck-link-field">
          <select value={links.some((l) => l.value === value) ? value : ''} disabled={readOnly} onChange={(e) => e.target.value && onChange(e.target.value)}>
            <option value="">{value && !links.some((l) => l.value === value) ? t('Other link (below)') : t('Choose a page…')}</option>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {links.filter((l) => l.group === g).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </optgroup>
            ))}
          </select>
          <input value={value ?? ''} readOnly={readOnly} onChange={(e) => onChange(e.target.value.trim())} placeholder={t('or paste a link: https://…')} />
          {value && !LINK_OK.test(value) ? <small className="field-error">{t('This link will not work: start it with https:// or pick a page above')}</small> : null}
        </div>
      </FieldLabel>
    ),
  }
}

// "2026-12-31 23:59" in the page data (what sections.tsx parses), the browser's date-time picker in the panel
function dateTimeField(label: string) {
  return {
    type: 'custom',
    label,
    render: ({ value, onChange, readOnly }: { value?: string; onChange: (v: string) => void; readOnly?: boolean }) => (
      <FieldLabel label={label}>
        <input className="puck-field-input" type="datetime-local" value={(value ?? '').trim().replace(' ', 'T').slice(0, 16)} readOnly={readOnly} onChange={(e) => onChange(e.target.value.replace('T', ' '))} />
      </FieldLabel>
    ),
  }
}

// emoji icons are hard to type on a computer: a grid of common ones, the box still takes any emoji
const ICONS = ['✨', '🚚', '📦', '↩️', '💳', '🔒', '🛡️', '🎁', '⭐', '🏆', '💯', '👍', '❤️', '💬', '📞', '🕒', '🌿', '🌱', '♻️', '☕', '🍰', '🥗', '🌸', '💎', '👕', '👟', '📚', '📱', '🏠', '🧸', '💪', '🇻🇳']
function iconField(label: string) {
  return {
    type: 'custom',
    label,
    render: ({ value, onChange, readOnly }: { value?: string; onChange: (v: string) => void; readOnly?: boolean }) => (
      <FieldLabel label={label}>
        <div className="puck-icon-field">
          <input value={value ?? ''} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} maxLength={4} />
          <div className="icon-grid">
            {ICONS.map((i) => (
              <button key={i} type="button" className={i === value ? 'selected' : ''} disabled={readOnly} onClick={() => onChange(i)}>{i}</button>
            ))}
          </div>
        </div>
      </FieldLabel>
    ),
  }
}

// Texts typed straight on the canvas (Shopify / Wix / Framer): sections render these through txt() / paragraphs(),
// which take Puck's inline-edit element. Links, URLs, dates, icons and menu labels (filtered as strings) stay in the panel.
const INLINE = new Set(['title', 'heading', 'subtitle', 'buttonLabel', 'text', 'about', 'caption'])
// the same inside list rows (FAQ questions, quotes, slides, tabs...)
const INLINE_ROW = new Set(['title', 'text', 'question', 'answer', 'quote', 'name', 'role', 'caption', 'buttonLabel'])
// row `label` is display text only in Stats `items`; Lookbook `spots` and header `links` use it in logic
const inline = (key: string, type: string, row: string | false) =>
  (type === 'text' || type === 'textarea') && (row ? INLINE_ROW.has(key) || (row === 'items' && key === 'label') : INLINE.has(key))

// starter content of a dropped block (sections.tsx is English, shared with the storefront): its display texts in the
// admin language; layout values ('large', 'left'...) are left alone
const TEXT_KEYS = new Set([...INLINE, ...INLINE_ROW, 'button2Label', 'label'])
function trDefaults<T>(v: T, key = ''): T {
  if (typeof v === 'string') return (TEXT_KEYS.has(key) && v ? t(v) : v) as T
  if (Array.isArray(v)) return v.map((x) => trDefaults(x, key)) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trDefaults(x, k)])) as T
  return v
}

// row = fields of a list item; style = the Style group (no canvas text there)
function translateFields(fields: FieldMap, up?: Upload, nested: false | 'style' | { row: string } = false): FieldMap {
  return Object.fromEntries(
    Object.entries(fields).map(([key, f]) => [
      key,
      up && /^(imageUrl|beforeUrl|afterUrl|ogImage|bgImage)$/.test(key)
        ? imageField(t(f.label), up)
        : /^(brandColor|bgColor|textColor|color)$/.test(key)
          ? colorField(t(f.label))
        : up?.links && /^(buttonLink|button2Link|link)$/.test(key) && f.type === 'text'
          ? linkField(t(f.label), up.links)
        : key === 'endsAt'
          ? dateTimeField(t(f.label))
        : key === 'icon' && typeof nested === 'object'
          ? iconField(t(f.label))
        : f.type === 'array'
          ? { ...f, label: t(f.label), defaultItemProps: trDefaults(f.defaultItemProps), arrayFields: translateFields(f.arrayFields as FieldMap, up, { row: key }), getItemSummary: (item: unknown, i?: number) => t(f.getItemSummary?.(item, i) ?? '') }
          : f.type === 'object'
            ? { ...f, label: t(f.label), objectFields: translateFields(f.objectFields as FieldMap, up, 'style') }
          : 'options' in f
            ? { ...f, label: t(f.label), options: f.options.map((o) => ({ ...o, label: t(o.label) })) }
            : { ...f, label: t(f.label), ...(up && nested !== 'style' && inline(key, f.type, typeof nested === 'object' && nested.row) ? { contentEditable: true } : {}) },
    ]),
  ) as FieldMap
}

const usePuck = createUsePuck()

// the long texts that sections.tsx paragraphs() formats: say how, under the box
const MARKED: Record<string, RegExp> = { RichText: /^text$/, ImageWithText: /^text$/, Card: /^text$/, FAQ: /answer$/ }
function MarksHint({ name }: { name: string }) {
  const type = usePuck((s) => s.selectedItem?.type)
  return type && MARKED[type]?.test(name) ? <small className="field-hint">{t('**bold**, [words](link), a line starting with "- " = list')}</small> : null
}

// the page's own settings (style, palette, fonts, SEO) only show when no block is selected: one click gets there
function PageLookButton() {
  const dispatch = usePuck((s) => s.dispatch)
  return (
    <button type="button" className="secondary icon-btn" title={t('Page look: style, colours, fonts, SEO')} aria-label={t('Page look')} onClick={() => dispatch({ type: 'setUi', ui: { itemSelector: null, rightSideBarVisible: true } })}>
      <Palette size={17} aria-hidden />
    </button>
  )
}

// the canvas texts get data-field=<prop>, so a right-click there knows which field to size (builder/TextMenu.tsx)
// an empty inline text is still a (truthy) element, so `p.buttonLabel ? <Button/> : null` drew an empty button in the
// editor only: give the block '' then, as on the live site (the text is added from the fields panel)
const markInline = (p: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(p).map(([k, v]) => [k, INLINE.has(k) && isValidElement(v) ? (String((v.props as { value?: unknown }).value ?? '').trim() ? <span data-field={k}>{v}</span> : '') : v]))

// Puck hands render() only the props that have a field; fontSizes has no input of its own (the boxes sit by each text)
const FONT_SIZES_FIELD = { type: 'custom' as const, render: () => <></> }

// "Size" next to a block's display texts (title, text...), like a font size box in an office app: stored per field in
// props.fontSizes; sections.tsx renders the text at that px. Page settings, list rows and links get none.
function SizedField({ name, children }: { name: string; children: ReactNode }) {
  const selected = usePuck((s) => s.selectedItem)
  const selector = usePuck((s) => s.appState.ui.itemSelector)
  const dispatch = usePuck((s) => s.dispatch)
  if (!selected || !selector || !INLINE.has(name)) return <>{children}</>
  const sizes = (selected.props.fontSizes ?? {}) as Record<string, string>
  const pick = (value: string) => {
    const { [name]: _old, ...rest } = sizes
    const fontSizes = value ? { ...rest, [name]: value } : rest
    dispatch({ type: 'replace', destinationIndex: selector.index, destinationZone: selector.zone ?? 'root:default-zone', data: { ...selected, props: { ...selected.props, fontSizes } } })
  }
  return (
    <div className="sized-field">
      <select className="field-size" aria-label={t('Text size')} title={t('Text size')} value={sizes[name] ?? ''} onChange={(e) => pick(e.target.value)}>
        <option value="">{t('Font size')}</option>
        {FONT_SIZES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      {children}
    </div>
  )
}

// how Google and Facebook will show the page (Shopify / Wix "search engine listing")
function SeoPreview({ site, shop, page }: { site: string; shop?: string; page?: string }) {
  const data = usePuck((s) => s.appState.data) as unknown as PageData
  const meta = pageMeta(data, site)
  const host = location.hostname
  return (
    <FieldLabel label={t('Search & share preview')}>
      <div className="seo-preview">
        <div className="seo-google">
          <small>{host}</small>
          <strong>{meta.title.length > 60 ? meta.title.slice(0, 59) + '…' : meta.title}</strong>
          <p>{meta.description ? (meta.description.length > 160 ? meta.description.slice(0, 159) + '…' : meta.description) : t('Add an SEO description, or Google picks text from the page.')}</p>
        </div>
        <div className="seo-share">
          {meta.image ? <img src={meta.image} alt="" /> : <div className="seo-noimg">{t('No share image')}</div>}
          <small>{host.toUpperCase()}</small>
          <strong>{meta.title}</strong>
        </div>
        <small className="muted">{t('Title {n}/60 · description {m}/160', { n: meta.title.length, m: meta.description.length })}</small>
        {shop && page ? <ShareLink shop={shop} path={encodeURIComponent(page)} note={t('Shows the published version. Re-publish, then use the Facebook Sharing Debugger to refresh an old preview.')} /> : null}
      </div>
    </FieldLabel>
  )
}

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

// block list as icon tiles (Elementor / Webflow add panel); app blocks get the puzzle piece
const BLOCK_ICONS: Record<string, LucideIcon> = { Row: Columns3, Heading: Heading, Button: MousePointerClick, Image: Image, Divider: Minus, Hero: PanelTop, ImageWithText: LayoutPanelLeft, RichText: Type, Banner: Megaphone, Columns: LayoutGrid, Card: SquareStack, Gallery: Images, Video: Video, Map: MapPin, Synced: Link2, Spacer: MoveVertical, ProductGrid: ShoppingBag, FeaturedProduct: ShoppingCart, CollectionList: FolderOpen, Lookbook: Tag, ProductMain: Box, CollectionMain: LayoutList, ProductMetafields: FileText, CollectionMetafields: FileText, Metaobjects: Database, Slideshow: GalleryHorizontal, Tabs: PanelsTopLeft, FAQ: CircleHelp, BeforeAfter: Scale, Stats: ChartColumn, Countdown: Timer, Features: Sparkles, Testimonials: Quote, LogoList: Award, Model3D: Boxes, Spline3D: Shapes, SiteHeader: AppWindow, SiteFooter: PanelBottom }

// left "Blocks" list in groups (Elementor-style); app blocks fall into Puck's "Other"
const CATEGORIES: Record<string, { title: string; components: string[] }> = {
  basics: { title: 'Basics', components: ['Row', 'Sidebar', 'Heading', 'Button', 'Image', 'Divider', 'Hero', 'ImageWithText', 'RichText', 'Banner', 'Columns', 'Card', 'Gallery', 'Video', 'Map', 'Synced', 'Spacer'] },
  products: { title: 'Products', components: ['ProductGrid', 'FeaturedProduct', 'CollectionList', 'Lookbook', 'ProductMain', 'CollectionMain', 'ProductMetafields', 'CollectionMetafields', 'Metaobjects'] },
  interactive: { title: 'Interactive', components: ['Slideshow', 'Tabs', 'FAQ', 'BeforeAfter', 'Stats', 'Countdown', 'Features', 'Testimonials', 'LogoList'] },
  threeD: { title: '3D', components: ['Model3D', 'Spline3D'] },
  layout: { title: 'Header & footer', components: ['SiteHeader', 'SiteFooter'] },
}

// alt text for the image of these blocks, right under the image field. Added here, not in sections.tsx, because
// the AI registry is exported from the section fields (ai/tools/export_registry.mjs) and must not change.
const ALT_TYPES = new Set(['ImageWithText', 'Card'])
function withAlt(type: string, fields: FieldMap): FieldMap {
  if (!ALT_TYPES.has(type)) return fields
  const alt = { type: 'text', label: t('Alt text (what the image shows)') }
  return Object.fromEntries(Object.entries(fields).flatMap(([k, f]) => (k === 'imageUrl' ? [[k, f], ['alt', alt]] : [[k, f]]))) as FieldMap
}

function builderConfig(ctx: Parameters<typeof createSections>[0], accent?: string, up?: Upload, extra: Record<string, FieldMap> = {}, page?: string): Config {
  const vars = accentVars(accent)
  const sections = createSections(ctx)
  return {
    categories: Object.fromEntries(
      Object.entries(CATEGORIES).map(([key, c]) => [key, { title: t(c.title), components: c.components.filter((type) => sections[type]) }]),
    ),
    components: Object.fromEntries(
      Object.entries(sections).map(([type, s]) => [
        type,
        { label: t(s.label), fields: { ...withAlt(type, { ...translateFields(s.fields, up), ...extra[type] }), fontSizes: FONT_SIZES_FIELD }, defaultProps: trDefaults(s.defaultProps), render: (p: Record<string, unknown>) => s.render(markInline(p)) },
      ]),
    ),
    root: {
      fields: { ...translateFields(pageRoot.fields, up), seoPreview: { type: 'custom', label: t('Search & share preview'), render: () => <SeoPreview site={ctx.store?.name ?? ''} shop={ctx.shop} page={page} /> } },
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
  const [guide, setGuide] = useState(() => !tourSeen())
  // autosave (Wix / Framer): the draft is saved 2 s after the last edit; publishing stays a separate, explicit step
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const edits = useRef(0) // bumps on every edit, so a save that finishes after newer edits keeps "unsaved"
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef<Data | null>(null)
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
  // back from the Collections tab opened by the "Create a collection" link: show the new one in the pickers.
  // visibilitychange, not window focus: clicking from the canvas iframe into a field also focuses the window,
  // and the refetch -> new config -> Puck rebuilding the fields would steal the focus from that field.
  useEffect(() => {
    const onShow = () => document.visibilityState === 'visible' && collectionsQuery.refetch()
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  })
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
      }, store.theme?.accent, { slug: store.slug, token, notify, pick: setImage, links: [
        { group: t('Pages'), label: t('Home page'), value: '#/' },
        ...pagesQuery.data
          .filter((p) => p.slug !== 'home' && !Object.values({ ...LAYOUT_SLUGS, ...TEMPLATE_SLUGS }).includes(p.slug as never))
          .map((p) => ({ group: t('Pages'), label: p.title, value: `#/pages/${p.slug}` })),
        { group: t('Collections'), label: t('All products'), value: '#/collections/all' },
        ...collectionsQuery.data.map((c) => ({ group: t('Collections'), label: c.name, value: `#/collections/${c.slug}` })),
        ...productsQuery.data.slice(0, 200).map((p) => ({ group: t('Products'), label: p.name, value: `#/products/${p.id}` })),
      ] }, {
        ProductGrid: {
          products: { type: 'custom', label: t('Products'), render: () => <ProductsField products={productsQuery.data} onEdit={setQuick} /> },
        } as unknown as FieldMap,
      }, slug && !Object.values({ ...LAYOUT_SLUGS, ...TEMPLATE_SLUGS }).includes(slug as never) ? slug : undefined)
    },
    // notify is left out on purpose: a new function each render would remount Puck's config
    [slug, pagesQuery.data, productsQuery.data, collectionsQuery.data, appsQuery.data, metafieldsQuery.data, collectionFieldsQuery.data, metaobjectsQuery.data, savedQuery.data, store.currency, store.slug, store.name, store.theme?.logoUrl, store.theme?.accent, token],
  )

  // Puck's overrides are component types: a new object each render would remount the fields panel, and the
  // field being typed in loses focus (first keystroke -> "unsaved" -> re-render). Built once per config.
  const notifyRef = useRef(notify)
  notifyRef.current = notify
  const overrides = useMemo<Partial<Overrides>>(
    () => ({
      // right-click a text on the canvas -> font size menu
      iframe: ({ children, document }) => <CanvasTextMenu document={document}>{children}</CanvasTextMenu>,
      drawerItem: ({ name }) => {
        const Icon = BLOCK_ICONS[name] ?? Puzzle
        return (
          <div className="block-tile">
            <Icon size={22} strokeWidth={1.6} aria-hidden />
            <span>{config.components[name]?.label ?? name}</span>
          </div>
        )
      },
      // "Collection" pickers (Product grid, Collection metafields): a way to make a new one without leaving the draft
      fieldTypes: {
        text: ({ children, name }) => <SizedField name={name}>{children}</SizedField>,
        textarea: ({ children, name }) => (
          <>
            <SizedField name={name}>{children}</SizedField>
            <MarksHint name={name} />
          </>
        ),
        select: ({ children, name }) =>
          name === 'collection' ? (
            <>
              {children}
              <a className="field-link" href="#/collections" target="_blank" rel="noreferrer">
                + {t('Create a collection')} ↗
              </a>
            </>
          ) : (
            children
          ),
      },
      fields: ({ children }) => (
        <>
          <AiSectionPanel slug={store.slug} token={token} notify={(m) => notifyRef.current(m)} />
          {children}
        </>
      ),
    }),
    [config, store.slug, token],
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
      {
        name: 'review',
        label: t('Page score'),
        icon: <Gauge />,
        render: () => <PageReviewPanel slug={store.slug} token={token} pageSlug={slug ?? ''} shopName={store.name} notify={(m) => notifyRef.current(m)} />,
      },
    ],
    [param, store.slug, store.name, slug, token, config],
  )

  const onPage = (page: PageDetail, message: string) => {
    window.clearTimeout(timer.current)
    latest.current = null
    pageQuery.setData(page)
    setDirty(false)
    setSavedAt(new Date())
    notify(message)
  }
  const autosave = useMutation<{ data: Data; edit: number }, PageDetail>(
    ({ data }) => apiRequest(`${base}/draft`, { method: 'PUT', token, body: JSON.stringify({ data }) }),
    {
      onSuccess: (page, { edit }) => {
        pageQuery.setData(page)
        setSavedAt(new Date())
        if (edit === edits.current) setDirty(false)
      },
      onError: notify,
    },
  )
  const onEdit = (data: Data) => {
    latest.current = data
    const edit = ++edits.current
    setDirty(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void autosave.mutate({ data, edit }).catch(() => undefined), 2000)
  }
  // leaving with an edit not yet saved (closing the tab inside the 2 s, or while offline) asks first; Ctrl/Cmd+S saves now
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault()
    }
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && latest.current) {
        e.preventDefault()
        window.clearTimeout(timer.current)
        void autosave.mutate({ data: latest.current, edit: edits.current }).catch(() => undefined)
      }
    }
    // the canvas is an iframe: typing there sends keys to its own window, so listen there too (re-attached every render)
    const wins = [window, ...Array.from(document.querySelectorAll('iframe'), (f) => f.contentWindow).filter((w): w is Window => !!w)]
    window.addEventListener('beforeunload', leave)
    wins.forEach((w) => w.addEventListener('keydown', key))
    return () => {
      window.removeEventListener('beforeunload', leave)
      wins.forEach((w) => w.removeEventListener('keydown', key))
    }
  })
  useEffect(() => () => window.clearTimeout(timer.current), [])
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
      {guide ? <BuilderTour onClose={() => setGuide(false)} /> : null}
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
        onChange={onEdit}
        overrides={overrides}
        renderHeaderActions={({ state }) => (
          <div className="builder-actions">
            {/* secondary actions are icons (name on hover) so the bar fits one row at 1280px */}
            <button type="button" className="secondary icon-btn guide-btn" onClick={() => setGuide(true)} title={t('Step-by-step tour of the editor')} aria-label={t('Guide')}>
              <CircleHelp size={17} aria-hidden />
            </button>
            <PageLookButton />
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
              className="btn secondary icon-btn view-customer"
              href={storefrontUrl(store, customerPath)}
              target="_blank"
              rel="noreferrer"
              title={`${t('View as customer')}: ${t('Opens the store as a shopper sees it: the published version, not this draft')}`}
              aria-label={t('View as customer')}
            >
              <ExternalLink size={17} aria-hidden />
            </a>
            <span className={page.publishedVersion ? 'badge success' : 'badge'}>
              {page.publishedVersion ? t('Live v{version}', { version: page.publishedVersion.version }) : t('Not published')}
            </span>
            <span className="badge save-status" title={t('Drafts save automatically. Ctrl+S saves now.')}>
              {autosave.isPending ? t('Saving…') : dirty ? t('Unsaved changes') : savedAt ? t('Saved {time}', { time: savedAt.toLocaleTimeString().slice(0, 5) }) : t('All changes saved')}
            </span>
            <select
              className="history-select"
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
            <button type="button" className="secondary icon-btn" disabled={busy} onClick={() => saveMutation.mutate(state.data).catch(() => undefined)} title={`${t('Save draft')} (Ctrl+S)`} aria-label={t('Save draft')}>
              <Save size={17} aria-hidden />
            </button>
            <button type="button" className="publish-btn" disabled={busy} onClick={() => publishMutation.mutate(state.data).catch(() => undefined)}>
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
