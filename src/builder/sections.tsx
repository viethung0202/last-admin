// SHARED FILE: identical copy in admin/src/builder/ and storefront/src/builder/.
// Edit one, copy to the other (`cp`), and keep backend/src/page/page.service.ts SECTION_TYPES in sync.
//
// Section registry for the page builder. Admin feeds it to Puck (fields = editor form,
// render = canvas preview); the storefront renders published JSON with renderPage()
// and never loads Puck. Page JSON = { root: { props }, content: [{ type, props }] }.
// Nested blocks: a 'slot' field holds child sections ({ type, props }[]) inside a prop, e.g. Columns.items.
import { createElement, Fragment, isValidElement, useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import './sections.css'

type Item = { id: string; name: string }
export type SectionProduct = Item & {
  status?: string
  description?: string | null
  images: Array<{ url: string; alt: string | null }>
  variants: Array<{ price: string; compareAtPrice?: string | null; stock: number }>
  collections: Array<{ collection: { id: string; slug: string } }>
  metafields?: Record<string, unknown>
  modelUrl?: string | null
}
export type SectionCollection = Item & { slug: string; metafields?: Record<string, unknown> }
// custom data (Settings -> Custom data): product metafield definitions and metaobject types with their entries
export type CustomField = { key: string; name: string; type: string; refType?: string | null }
export type MetaobjectType = { id: string; type: string; name: string; fields: CustomField[]; entries: Array<{ id: string; values: Record<string, unknown> }> }

export type SectionContext = {
  products: SectionProduct[]
  collections: SectionCollection[]
  money: (amount: number | string) => string
  // storefront passes its own ProductCard; admin falls back to the simple card below
  renderProduct?: (product: SectionProduct) => ReactNode
  // installed third-party apps (GET /stores/:slug/apps); each of their blocks becomes a section type
  apps?: InstalledApp[]
  shop?: string
  // each app's translate function for the few UI strings sections render themselves
  t?: (text: string) => string
  metafields?: CustomField[] // product metafield definitions
  collectionMetafields?: CustomField[]
  metaobjects?: MetaobjectType[]
  // admin canvas: show hints where the storefront would render nothing
  editor?: boolean
  // the store's name and Theme settings logo, for the header / footer blocks
  store?: { name: string; logoUrl?: string | null }
  // the store's saved blocks (editor Library): a "Synced block" shows one of them, so editing it changes every page
  savedBlocks?: Array<{ id: string; name: string; data: { type: string; props: Record<string, unknown> } }>
  // admin canvas: quick edit button on a product, or "add product" (no product) under a grid of that collection
  productTools?: (product?: SectionProduct, collection?: string) => ReactNode
  // admin canvas: "change image" button for an image prop of a block (list = images[index].imageUrl style props)
  imageTools?: (blockId: string, prop: string, list?: { key: string; index: number }) => ReactNode
  // product / collection templates (pages with slug "product" / "collection"): what the shopper is viewing
  // (the editor previews with a sample), and the storefront's own product / collection view for the Main blocks
  current?: { product?: SectionProduct; collection?: SectionCollection }
  renderMain?: () => ReactNode
}

// pages with these slugs are templates for every product / collection page
export const TEMPLATE_SLUGS = { product: 'product', collection: 'collection' } as const
// pages with these slugs replace the storefront's header / footer on every page once published
export const LAYOUT_SLUGS = { header: 'header', footer: 'footer' } as const

// Third-party app blocks (Shopify "theme app extensions"), declared by the app, validated by
// backend/src/apps/app-blocks.ts. Page JSON type: App__<app handle>__<block handle>.
export type AppField = { key: string; label: string; type: 'text' | 'number' | 'select'; options?: string[]; default?: string | number }
export type AppBlockDef = { handle: string; name: string; url: string; height: number; fields: AppField[] }
export type InstalledApp = { id: string; handle: string; name: string; developer: string; description: string; blocks: AppBlockDef[] }
export const appBlockType = (app: string, block: string) => `App__${app}__${block}`

type Option = { label: string; value: string | number }
export type Field =
  | { type: 'text' | 'textarea'; label: string }
  | { type: 'number'; label: string; min?: number; max?: number }
  | { type: 'select' | 'radio'; label: string; options: Option[] }
  | { type: 'slot'; label: string; allow: string[] }
  // a group of fields saved as one object prop (every block's `style`)
  | { type: 'object'; label: string; objectFields: Record<string, Field> }
  // a list of small items (FAQ questions, quotes, gallery images): Puck edits them as rows
  | { type: 'array'; label: string; arrayFields: Record<string, Field>; defaultItemProps: Record<string, unknown>; getItemSummary?: (item: any, index?: number) => string }

export type SectionDef = {
  label: string
  fields: Record<string, Field>
  defaultProps: Record<string, unknown>
  render: (props: any) => ReactNode
}

type SectionData = { type: string; props: Record<string, unknown> & { id?: string } }
export type PageData = {
  root: { props: Record<string, unknown> }
  content: SectionData[]
}

// What may go inside a Columns block (no Columns in Columns: one level of nesting is enough).
// Keep in sync with NESTED_TYPES in backend/src/page/page.service.ts.
export const NESTED_TYPES = ['Card', 'RichText', 'Banner', 'Heading', 'Button', 'Image', 'Divider', 'Spacer', 'Video'] // + app blocks, see appSections
const COLUMN_SLOTS = ['c1', 'c2', 'c3', 'c4']
// Sidebar's main column and every Row column also take content sections (keep in sync with backend page.service.ts SIDEBAR_MAIN_TYPES)
export const SIDEBAR_MAIN_TYPES = [...NESTED_TYPES, 'ProductGrid', 'FeaturedProduct', 'CollectionList', 'ImageWithText', 'FAQ', 'Testimonials', 'Gallery', 'Features', 'Stats', 'Tabs', 'Map']

// Only http(s) images and same-site / http(s) / mailto links ever reach the DOM.
// Image with text / Card: the editor's alt field (admin-only, so the AI registry stays the same), else the heading
const altOf = (p: Record<string, unknown>) => str(p.alt).trim() || str(p.title)
const safeSrc = (url: unknown) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : undefined)
const safeHref = (url: unknown) =>
  typeof url === 'string' && /^(#\/|\/(?!\/)|https?:\/\/|mailto:)/i.test(url) ? url : undefined

// Cloudinary uploads and Unsplash photos (sample pages, the image library): modern format, auto quality and a
// width ladder; other hosts load as they are
const CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/
const UNSPLASH = /^https:\/\/images\.unsplash\.com\/[^?#]+$/
const resizable = (url: string) => CLOUDINARY.test(url) || UNSPLASH.test(url.split('?')[0])
export function cdn(url: string, width: number) {
  if (CLOUDINARY.test(url)) return url.replace(CLOUDINARY, `$1f_auto,q_auto,c_limit,w_${width}/$2`)
  if (!UNSPLASH.test(url.split('?')[0])) return url
  // ponytail: drops h=; a cropped Unsplash link (w + h + fit=crop) loses its crop, fine for full photos
  const u = new URL(url)
  u.searchParams.delete('h')
  u.searchParams.set('w', String(width))
  u.searchParams.set('auto', 'format')
  if (!u.searchParams.has('q')) u.searchParams.set('q', '75')
  return u.href
}
// widest image the screen needs (CSS backgrounds have no srcset): phones get 800, big screens 1920
const screenWidth = () => (typeof window === 'undefined' ? 1920 : Math.min(1920, Math.ceil((window.innerWidth * (window.devicePixelRatio || 1)) / 400) * 400))
function Img({ src, alt, sizes = '100vw', eager }: { src?: string; alt: string; sizes?: string; eager?: boolean }) {
  if (!src) return null
  const cloud = resizable(src)
  return (
    <img
      src={cloud ? cdn(src, 1200) : src}
      srcSet={cloud ? [400, 800, 1200, 1800].map((w) => `${cdn(src, w)} ${w}w`).join(', ') : undefined}
      sizes={cloud ? sizes : undefined}
      alt={alt}
      loading={eager ? undefined : 'lazy'}
      decoding="async"
    />
  )
}
const CARD_SIZES = '(max-width: 750px) 50vw, 25vw'

// list props come from JSON that the AI or an old draft wrote: only objects survive, at most `max`
const items = (value: unknown, max = 24): Array<Record<string, unknown>> =>
  (Array.isArray(value) ? value : []).filter((x) => x && typeof x === 'object').slice(0, max)
// A text field with its own size (props.fontSizes, set next to the field in the editor): the value arrives wrapped in
// <Sized>, which txt() shows as is; str() and paragraphs() unwrap it so logic and attributes still get the string.
function Sized({ v, px }: { v: ReactNode; px: number }) {
  return (
    <span className="sec-fs" style={{ '--sec-fs': `${px}px` } as CSSProperties}>
      {v}
    </span>
  )
}
const unsized = (value: unknown): [unknown, number] => (isValidElement(value) && value.type === Sized ? [(value.props as { v: unknown }).v, (value.props as { px: number }).px] : [value, 0])
export const FONT_SIZES = ['10', '11', '12', '13', '14', '16', '18', '20', '24', '28', '32', '36', '40', '48', '56', '64', '72'] as const
function withFontSizes(p: Record<string, unknown>) {
  const sizes = p.fontSizes && typeof p.fontSizes === 'object' ? (p.fontSizes as Record<string, unknown>) : null
  if (!sizes) return p
  const out = { ...p }
  for (const [key, size] of Object.entries(sizes)) {
    const v = out[key]
    if ((FONT_SIZES as readonly unknown[]).includes(size) && ((typeof v === 'string' && v) || isValidElement(v))) out[key] = <Sized v={v as ReactNode} px={Number(size)} />
  }
  return out
}
const str = (value: unknown) => {
  const v = unsized(value)[0]
  return typeof v === 'string' ? v : ''
}
// a text prop to display: in the editor Puck hands over its inline-edit element for the text fields typed on the
// canvas (admin PageEditorPage INLINE), on the storefront it is the string. Use str() where the value is logic or an attribute.
// in the editor a text is an inline-edit element; an empty one counts as no text (no empty caption / " · " / heading)
const txt = (value: unknown): ReactNode =>
  typeof value === 'string' || (isValidElement(value) && !emptyInline(value)) ? value : ''
const emptyInline = (el: { props: unknown }) => {
  const props = el.props as { value?: unknown }
  return 'value' in props && !String(props.value ?? '').trim()
}

// YouTube / Vimeo page URL -> privacy-friendly embed URL; anything else is not embedded
export function videoEmbed(url: unknown): string | undefined {
  const u = str(url)
  const yt = u.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`
  const vimeo = u.match(/^https:\/\/(?:www\.)?vimeo\.com\/(\d{1,12})/)
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : undefined
}

// 3D: Google's <model-viewer> (what Shopify uses for 3D product media) for .glb/.gltf files,
// and Spline scenes embedded like a video
const MODEL_VIEWER = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@3.5.0/dist/model-viewer.min.js'
export const SAMPLE_MODEL = 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/SheenChair/glTF-Binary/SheenChair.glb'
export function modelSrc(url: unknown): string | undefined {
  const u = str(url).trim()
  return /^https:\/\/[^\s"'<>]+\.(glb|gltf)(\?[^\s"'<>]*)?$/i.test(u) ? u : undefined
}
export function splineSrc(url: unknown): string | undefined {
  const u = str(url).trim()
  return /^https:\/\/(my|prod)\.spline\.design\/[\w./-]+$/.test(u) ? u : undefined
}
// custom elements are registered per window, so the editor canvas iframe loads its own copy of the script
function loadModelViewer(el: Element | null) {
  const doc = el?.ownerDocument
  if (!doc || doc.querySelector(`script[src="${MODEL_VIEWER}"]`)) return
  const script = doc.createElement('script')
  script.type = 'module'
  script.src = MODEL_VIEWER
  doc.head.appendChild(script)
}

// <model-viewer> with the shared look; `interactive` adds drag/zoom (off in the editor so clicks select the block)
export function ModelViewer({ src, alt, interactive, rotate = true }: { src: string; alt: string; interactive: boolean; rotate?: boolean }) {
  return createElement('model-viewer', {
    ref: loadModelViewer,
    src,
    alt,
    'camera-controls': interactive ? '' : undefined,
    'disable-zoom': interactive ? undefined : '',
    'auto-rotate': rotate ? '' : undefined,
    'auto-rotate-delay': 0,
    'rotation-per-second': '24deg',
    'shadow-intensity': 1,
    exposure: 1.05,
    'interaction-prompt': 'none',
    ar: interactive ? '' : undefined,
    'ar-modes': 'webxr scene-viewer quick-look',
    loading: 'lazy',
  })
}

// "3D effects" on the page: cards tilt toward the mouse (the CSS reads --rx/--ry), hero and images get depth on scroll
const TILT = '.sec-card, .card, .sec-card-block, .sec-quote, .sec-gallery-item, .e-tilt'
function tiltCards(el: HTMLDivElement | null) {
  if (!el || el.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const cardOf = (e: PointerEvent) => (e.target instanceof Element ? (e.target.closest(TILT) as HTMLElement | null) : null)
  const move = (e: PointerEvent) => {
    const card = cardOf(e)
    if (!card || e.pointerType !== 'mouse') return
    const r = card.getBoundingClientRect()
    card.style.setProperty('--rx', `${(((e.clientY - r.top) / r.height) - 0.5) * -12}deg`)
    card.style.setProperty('--ry', `${(((e.clientX - r.left) / r.width) - 0.5) * 12}deg`)
  }
  const out = (e: PointerEvent) => {
    const card = cardOf(e)
    if (card && !(e.relatedTarget instanceof Node && card.contains(e.relatedTarget))) {
      card.style.removeProperty('--rx')
      card.style.removeProperty('--ry')
    }
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerout', out)
  return () => {
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerout', out)
  }
}

const opts = (...values: string[]) => values.map((v) => ({ label: v[0].toUpperCase() + v.slice(1), value: v }))
// a little formatting in long texts (Rich text, Image with text, Card, FAQ answers): **bold**, [words](link), "- " lists.
// ponytail: just these three, a rich-text editor if shops need more. The canvas shows the marks while typing.
const MARKS = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g
const marked = (line: string): ReactNode[] => {
  const out: ReactNode[] = []
  let last = 0
  for (const m of line.matchAll(MARKS)) {
    const href = m[3] ? safeHref(m[3]) : undefined
    out.push(line.slice(last, m.index), m[1] ? <strong key={m.index}>{m[1]}</strong> : href ? <a key={m.index} href={href} {...(/^https?:/i.test(href) ? { target: '_blank', rel: 'noreferrer' } : {})}>{m[2]}</a> : m[2])
    last = m.index + m[0].length
  }
  out.push(line.slice(last))
  return out
}
const BULLET = /^\s*[-•]\s+/
const paragraphs = (text: unknown) => {
  const [v, px] = unsized(text)
  const size = (n: ReactNode) => (px ? <Sized v={n} px={px} /> : n)
  return isValidElement(v) ? <p className="sec-pre">{size(v)}</p> : str(v)
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p, i) => {
      const lines = p.trim().split('\n')
      return lines.every((l) => BULLET.test(l))
        ? <ul key={i}>{lines.map((l, j) => <li key={j}>{size(marked(l.replace(BULLET, '')))}</li>)}</ul>
        : <p key={i}>{size(marked(p))}</p>
    })
}

// Every block's "Style" group (Elementor/Divi "Advanced" tab): spacing, background, alignment, width,
// hide per device, entrance animation. Values become classes on a wrapper (.sec-style in sections.css).
const STYLE_OPTIONS = {
  spaceTop: ['auto', 'none', 'small', 'large'],
  spaceBottom: ['auto', 'none', 'small', 'large'],
  background: ['none', 'surface', 'accent', 'dark'],
  align: ['auto', 'left', 'center', 'right'],
  width: ['auto', 'narrow', 'full'],
  hide: ['none', 'mobile', 'desktop'],
  animation: ['none', 'fade', 'slide-up', 'zoom', 'slide-left', 'slide-right', 'flip-up', 'swing', 'depth'],
  // body text in px like an office app (headings scale with it); 16 = as designed
  textSize: ['auto', '10', '11', '12', '13', '14', '15', '16', '18', '20', '22', '24', '28', '32'],
  // the block's section title (h2); 'auto' = as the design style draws it
  headingSize: ['auto', 'small', 'medium', 'large', 'xlarge'],
  headingAlign: ['auto', 'left', 'center', 'right'],
  headingCase: ['auto', 'normal', 'upper'],
  headingDeco: ['auto', 'none', 'line', 'double', 'star'],
  // phones only (max-width 750px), on top of the above
  mobileAlign: ['auto', 'left', 'center', 'right'],
  mobileSpace: ['auto', 'none', 'small'],
  mobileText: ['auto', 'smaller', 'larger'],
} as const
const STYLE_LABELS: Record<keyof typeof STYLE_OPTIONS, string> = {
  spaceTop: 'Space above', spaceBottom: 'Space below', background: 'Background', align: 'Text alignment',
  width: 'Width', hide: 'Hide on', animation: 'Entrance animation', textSize: 'Text size',
  headingSize: 'Title size', headingAlign: 'Title alignment', headingCase: 'Title letters', headingDeco: 'Title decoration',
  mobileAlign: 'Phone: text alignment', mobileSpace: 'Phone: space above/below', mobileText: 'Phone: text size',
}
export const STYLE_DEFAULTS = Object.fromEntries(Object.entries(STYLE_OPTIONS).map(([k, v]) => [k, v[0]]))
const STYLE_FIELD = {
  type: 'object',
  label: 'Style',
  objectFields: {
    ...Object.fromEntries(
      Object.entries(STYLE_OPTIONS).map(([k, v]) => [
        k,
        { type: v.length > 3 ? 'select' : 'radio', label: STYLE_LABELS[k as keyof typeof STYLE_OPTIONS], options: opts(...v) } as Field,
      ]),
    ),
    imageUrl: { type: 'text', label: 'Background image URL' },
  },
} satisfies Field
const STYLE_CLASS: Record<keyof typeof STYLE_OPTIONS, string> = { spaceTop: 'st', spaceBottom: 'sb', background: 'bg', align: 'al', width: 'w', hide: 'hide', animation: 'anim', textSize: 'tx', headingSize: 'hs', headingAlign: 'ha', headingCase: 'hc', headingDeco: 'hd', mobileAlign: 'mal', mobileSpace: 'msp', mobileText: 'mtx' }

// a text size from the list -> zoom for the text elements (sections.css .tx), relative to the 16px the blocks are drawn at
const ROOT_TEXT_SIZES = ['12', '13', '14', '15', '16', '17', '18', '20'] as const
// 0 = nothing to set: a block on 'auto' follows the page, a page on 16 is as designed (a block on 16 still overrides the page)
function textZoom(value: unknown, allowed: readonly string[], none: string) {
  return typeof value === 'string' && value !== none && allowed.includes(value) ? Number(value) / 16 : 0
}

// wraps a block in its style classes; nothing changes for a block left on the defaults
function styled(style: unknown, node: ReactNode): ReactNode {
  const s = (style && typeof style === 'object' ? style : {}) as Record<string, unknown>
  const classes = Object.entries(STYLE_OPTIONS)
    .filter(([k, v]) => s[k] !== v[0] && (v as readonly unknown[]).includes(s[k]))
    .map(([k]) => `${STYLE_CLASS[k as keyof typeof STYLE_OPTIONS]}-${s[k]}`)
  const image = safeSrc(s.imageUrl)
  if (image) classes.push('bg-image')
  const css: Record<string, string | number> = {}
  // React sets the value with style.setProperty, so a URL cannot add other declarations
  if (image) css['--sec-style-image'] = `url(${JSON.stringify(cdn(image, screenWidth()))})`
  const tx = textZoom(s.textSize, STYLE_OPTIONS.textSize, 'auto')
  if (tx) {
    css['--sec-tx'] = tx
    classes.push('tx')
  }
  if (!classes.length) return node
  return (
    <div className={`sec-style ${classes.join(' ')}`} style={Object.keys(css).length ? (css as CSSProperties) : undefined}>
      {node}
    </div>
  )
}
// Button look for every block that has a button: '' = follow the design style / palette.
const BUTTON_FIELD = {
  type: 'object',
  label: 'Button style',
  objectFields: {
    variant: { type: 'select', label: 'Look', options: [{ label: 'Default', value: '' }, ...opts('filled', 'outline', 'text')] },
    size: { type: 'radio', label: 'Size', options: opts('small', 'medium', 'large') },
    shape: { type: 'select', label: 'Shape', options: [{ label: 'Default', value: '' }, ...opts('square', 'rounded', 'pill')] },
    color: { type: 'text', label: 'Button color' },
  },
} satisfies Field
const BUTTON_DEFAULTS = { variant: '', size: 'medium', shape: '', color: '' }
// display:contents wrapper: classes + variables reach the buttons inside without changing the layout
function buttonStyled(b: unknown, node: ReactNode): ReactNode {
  const v = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>
  const classes = [
    ['filled', 'outline', 'text'].includes(v.variant as string) ? `bv-${v.variant}` : '',
    ['small', 'large'].includes(v.size as string) ? `bz-${v.size}` : '',
  ].filter(Boolean)
  const css: Record<string, string> = {}
  const c = hex(v.color)
  if (c) Object.assign(css, { '--sec-btn': c, '--sec-light-btn': c, '--sec-btn-text': isLight(c) ? '#121212' : '#fff', '--sec-light-btn-text': isLight(c) ? '#121212' : '#fff' })
  if (BUTTON_SHAPES[v.shape as string]) css['--sec-btn-radius'] = BUTTON_SHAPES[v.shape as string]
  if (!classes.length && !Object.keys(css).length) return node
  return <div className={`sec-bs ${classes.join(' ')}`} style={css as CSSProperties}>{node}</div>
}
const hasButton = (d: SectionDef) => 'buttonLabel' in d.fields || Object.values(d.fields).some((f) => f.type === 'array' && 'buttonLabel' in (f.arrayFields ?? {}))
const withStyle = (defs: Record<string, SectionDef>): Record<string, SectionDef> =>
  Object.fromEntries(
    Object.entries(defs).map(([type, d]) => {
      const btn = hasButton(d)
      return [
        type,
        {
          ...d,
          fields: { ...d.fields, ...(btn ? { button: BUTTON_FIELD } : {}), style: STYLE_FIELD },
          defaultProps: { ...d.defaultProps, ...(btn ? { button: BUTTON_DEFAULTS } : {}), style: STYLE_DEFAULTS },
          render: (p) => styled(p.style, btn ? buttonStyled(p.button, d.render(withFontSizes(p))) : d.render(withFontSizes(p))),
        },
      ]
    }),
  )

function Button({ label, href, light, second }: { label?: ReactNode; href?: unknown; light?: boolean; second?: boolean }) {
  const safe = safeHref(href)
  return label && safe ? (
    <a className={`sec-btn${light ? ' light' : ''}${second ? ' second' : ''}`} href={safe}>
      {label}
    </a>
  ) : null
}

// The app's page runs in a sandboxed iframe without allow-same-origin: it cannot touch the shop's
// DOM, cookies or storage. It gets its settings in the query string (plus shop, block, locale, and product on
// product templates) and may ask for a height with parent.postMessage({ type: 'hula:resize', height }, '*').
// Links may move the shop page only when the shopper clicks one (allow-top-navigation-by-user-activation).
function AppFrame({ app, block, settings, shop, product }: { app: string; block: AppBlockDef; settings: Record<string, unknown>; shop?: string; product?: string }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(block.height)
  useEffect(() => {
    // the editor renders inside Puck's preview iframe, so listen on the frame's own window
    const win = ref.current?.ownerDocument.defaultView
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || e.data?.type !== 'hula:resize') return
      const h = Number(e.data.height)
      if (h >= 40) setHeight(Math.min(h, 2000))
    }
    win?.addEventListener('message', onMessage)
    return () => win?.removeEventListener('message', onMessage)
  }, [])
  const src = safeSrc(block.url)
  if (!src) return null
  const url = new URL(src)
  url.searchParams.set('shop', shop ?? '')
  url.searchParams.set('block', `${app}/${block.handle}`)
  // the storefront language (set from the store's theme), so an app can match the page: 'vi' or 'en'
  url.searchParams.set('locale', document.documentElement.lang || 'vi')
  if (product) url.searchParams.set('product', product)
  for (const f of block.fields) url.searchParams.set(f.key, String(settings[f.key] ?? ''))
  return (
    <div className="sec-app">
      <iframe ref={ref} src={url.toString()} title={block.name} sandbox="allow-scripts allow-forms allow-popups allow-top-navigation-by-user-activation" loading="lazy" style={{ height }} />
    </div>
  )
}

function appSections(ctx: SectionContext): Record<string, SectionDef> {
  return Object.fromEntries(
    (ctx.apps ?? []).flatMap((app) =>
      app.blocks.map((block): [string, SectionDef] => [
        appBlockType(app.handle, block.handle),
        {
          label: `${app.name}: ${block.name}`,
          fields: Object.fromEntries(
            block.fields.map((f): [string, Field] => [
              f.key,
              f.type === 'select'
                ? { type: 'select', label: f.label, options: (f.options ?? []).map((o) => ({ label: o, value: o })) }
                : { type: f.type, label: f.label },
            ]),
          ),
          defaultProps: Object.fromEntries(block.fields.map((f) => [f.key, f.default ?? (f.type === 'select' ? f.options?.[0] : '')])),
          render: (p) => <AppFrame app={app.handle} block={block} settings={p} shop={ctx.shop} product={ctx.current?.product?.id} />,
        },
      ]),
    ),
  )
}

// a metaobject entry's label: its first text field
export function entryTitle(type: MetaobjectType | undefined, entryId: unknown) {
  const entry = type?.entries.find((e) => e.id === entryId)
  const title = type?.fields.find((f) => f.type === 'TEXT')
  return entry ? String((title && entry.values[title.key]) ?? Object.values(entry.values)[0] ?? '') : ''
}

// one custom-data value as text (or an image for IMAGE fields, the entry's title for METAOBJECT references)
function FieldValue({ field, value, t, metaobjects }: { field: CustomField; value: unknown; t: (text: string) => string; metaobjects?: MetaobjectType[] }) {
  if (field.type === 'METAOBJECT') return <>{entryTitle(metaobjects?.find((m) => m.type === field.refType), value)}</>
  if (field.type === 'IMAGE') return safeSrc(value) ? <Img src={safeSrc(value)} alt={field.name} /> : null
  if (field.type === 'BOOLEAN') return <>{t(value ? 'Yes' : 'No')}</>
  if (field.type === 'DATE') return <>{new Date(`${value}T00:00:00`).toLocaleDateString()}</>
  return <>{String(value)}</>
}
const filled = (v: unknown) => v !== undefined && v !== null && v !== ''

function SimpleCard({ product, money }: { product: SectionProduct; money: SectionContext['money'] }) {
  const image = product.images[0]
  const price = Math.min(...product.variants.map((v) => Number(v.price)))
  return (
    <a className="sec-card" href={`#/products/${product.id}`}>
      <div className="sec-card-media">{image ? <Img src={safeSrc(image.url)} alt={image.alt ?? product.name} sizes={CARD_SIZES} /> : null}</div>
      <strong>{product.name}</strong>
      <span className="sec-price">{Number.isFinite(price) ? money(price) : ''}</span>
    </a>
  )
}

// ---- interactive blocks: small components (hooks), so they work both in Puck and in renderPage()
const reducedMotion = (el: Element | null) => !!el?.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches

// Slideshow: a scroll-snap track (swipe works natively), arrows scroll one slide, optional autoplay
function Slideshow({ slides, autoplay, height, editor }: { slides: Array<Record<string, unknown>>; autoplay: boolean; height: string; editor?: boolean }) {
  const track = useRef<HTMLDivElement>(null)
  const go = (dir: number) => {
    const el = track.current
    if (!el) return
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    const left = dir > 0 && end ? 0 : el.scrollLeft + dir * el.clientWidth
    el.scrollTo({ left, behavior: reducedMotion(el) ? 'auto' : 'smooth' })
  }
  useEffect(() => {
    if (!autoplay || editor || reducedMotion(track.current)) return
    const id = setInterval(() => go(1), 5000)
    return () => clearInterval(id)
  }, [autoplay, editor])
  return (
    <div className={`sec-slideshow h-${height}`}>
      <div className="sec-slides" ref={track}>{slides.map((s, i) => <div key={i} className="sec-slide">{s.node as ReactNode}</div>)}</div>
      {slides.length > 1 ? (
        <>
          <button type="button" className="sec-slide-nav prev" aria-label="Previous" onClick={() => go(-1)}>‹</button>
          <button type="button" className="sec-slide-nav next" aria-label="Next" onClick={() => go(1)}>›</button>
        </>
      ) : null}
    </div>
  )
}

function Tabs({ tabs }: { tabs: Array<{ title: ReactNode; body: ReactNode }> }) {
  const [open, setOpen] = useState(0)
  const current = Math.min(open, tabs.length - 1)
  return (
    <div className="sec-tabs">
      <div role="tablist">
        {tabs.map((tab, i) => (
          <button key={i} type="button" role="tab" aria-selected={i === current} onClick={() => setOpen(i)}>
            {tab.title}
          </button>
        ))}
      </div>
      {tabs[current] ? <div role="tabpanel" className="sec-tab-panel">{tabs[current].body}</div> : null}
    </div>
  )
}

// Before / after: the "before" image is clipped at the slider position
function Compare({ before, after, beforeLabel, afterLabel, children }: { before?: string; after?: string; beforeLabel: string; afterLabel: string; children?: ReactNode }) {
  const [pos, setPos] = useState(50)
  return (
    <div className="sec-compare" style={{ '--pos': `${pos}%` } as CSSProperties}>
      {after ? <Img src={after} alt={afterLabel} /> : <div className="sec-placeholder" />}
      <div className="sec-compare-before">{before ? <Img src={before} alt={beforeLabel} /> : <div className="sec-placeholder" />}</div>
      {beforeLabel ? <span className="sec-compare-tag before">{beforeLabel}</span> : null}
      {afterLabel ? <span className="sec-compare-tag after">{afterLabel}</span> : null}
      <input type="range" min={0} max={100} value={pos} aria-label={`${beforeLabel} / ${afterLabel}`} onChange={(e) => setPos(Number(e.target.value))} />
      {children}
    </div>
  )
}

// number that counts up once it scrolls into view
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value)
  // 4.9 stays 4.9 (ratings): count up in steps of the value's own decimals, at most 2
  const decimals = Math.min(2, (String(value).split('.')[1] ?? '').length)
  const scale = 10 ** decimals
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    const win = el?.ownerDocument.defaultView
    if (!el || !win || reducedMotion(el)) return setShown(value)
    setShown(0)
    let frame = 0
    const io = new win.IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      io.disconnect()
      const start = win.performance.now()
      const step = (now: number) => {
        const k = Math.min(1, (now - start) / 1400)
        setShown(Math.round(value * (1 - (1 - k) ** 3) * scale) / scale)
        if (k < 1) frame = win.requestAnimationFrame(step)
      }
      frame = win.requestAnimationFrame(step)
    })
    io.observe(el)
    return () => {
      io.disconnect()
      win.cancelAnimationFrame(frame)
    }
  }, [value])
  return <span ref={ref}>{shown.toLocaleString('vi-VN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>
}

// Product search: goes to the storefront's #/search/<words> (filtered client-side there). Uses the frame's own window,
// so in the editor canvas it only changes the preview's hash.
// Header menu: a normal row on desktop; on phones (sections.css max-width 750px) a ☰ button opens it as a side drawer
export function NavDrawer({ label, closeLabel, children }: { label: string; closeLabel: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="sec-burger" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      <nav className={`sec-drawer${open ? ' open' : ''}`} aria-label={label} onClick={(e) => (e.target as Element).closest('a') && setOpen(false)}>
        <button type="button" className="sec-drawer-close" aria-label={closeLabel} onClick={() => setOpen(false)}>✕</button>
        {children}
      </nav>
      {open ? <div className="sec-drawer-backdrop" onClick={() => setOpen(false)} /> : null}
    </>
  )
}

export function SearchBox({ placeholder, className }: { placeholder: string; className?: string }) {
  return (
    <form
      role="search"
      className={`sec-search${className ? ` ${className}` : ''}`}
      onSubmit={(e) => {
        e.preventDefault()
        const q = String(new FormData(e.currentTarget).get('q') ?? '').trim()
        const win = e.currentTarget.ownerDocument.defaultView
        if (q && win) win.location.hash = `#/search/${encodeURIComponent(q)}`
      }}
    >
      {/* magnifier icon; the field opens when it gets focus (clicking the icon focuses it: the label wraps both) */}
      <label title={placeholder}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input type="search" name="q" placeholder={placeholder} aria-label={placeholder} maxLength={100} />
      </label>
    </form>
  )
}

function Countdown({ end, labels, doneText }: { end: number; labels: string[]; doneText: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const left = Math.max(0, Math.floor((end - now) / 1000))
  if (left === 0) return <p className="sec-countdown-done">{doneText}</p>
  const parts = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60]
  return (
    <div className="sec-countdown-clock" role="timer">
      {parts.map((n, i) => (
        <div key={i}>
          <strong>{String(n).padStart(2, '0')}</strong>
          <span>{labels[i]}</span>
        </div>
      ))}
    </div>
  )
}

export function createSections(ctx: SectionContext): Record<string, SectionDef> {
  const collectionOptions = [
    { label: 'All products', value: 'all' },
    ...ctx.collections.map((c) => ({ label: c.name, value: c.slug })),
  ]
  const plainCard = (p: SectionProduct) =>
    ctx.renderProduct ? <div key={p.id}>{ctx.renderProduct(p)}</div> : <SimpleCard key={p.id} product={p} money={ctx.money} />
  const card = (p: SectionProduct) =>
    ctx.productTools ? (
      <div key={p.id} className="sec-card-tools">
        {plainCard(p)}
        {ctx.productTools(p)}
      </div>
    ) : plainCard(p)

  const apps = appSections(ctx)
  const tr = ctx.t ?? String
  const imageTool = (id: unknown, prop = 'imageUrl', list?: { key: string; index: number }) =>
    ctx.imageTools && typeof id === 'string' ? ctx.imageTools(id, prop, list) : null
  const hint = (text: string) => (ctx.editor ? <p className="sec-block sec-muted">{tr(text)}</p> : null)
  const metafields = ctx.metafields ?? []
  const collectionMetafields = ctx.collectionMetafields ?? []
  const metaobjects = ctx.metaobjects ?? []
  // heading + name/value rows of one product's or collection's filled metafields
  const specs = (title: unknown, defs: CustomField[], which: unknown, values: Record<string, unknown> = {}) => {
    const rows = defs.filter((f) => (which === 'all' || f.key === which) && filled(values[f.key]))
    if (rows.length === 0) return hint('No metafield values yet.')
    return (
      <section className="sec-block">
        {title ? <h2>{title as ReactNode}</h2> : null}
        <dl className="sec-specs">
          {rows.map((f) => (
            <div key={f.key}>
              <dt>{f.name}</dt>
              <dd><FieldValue field={f} value={values[f.key]} t={tr} metaobjects={metaobjects} /></dd>
            </div>
          ))}
        </dl>
      </section>
    )
  }
  const fieldOptions = (defs: CustomField[]) => [{ label: 'All fields', value: 'all' }, ...defs.map((f) => ({ label: f.name, value: f.key }))]
  const all: Record<string, SectionDef> = withStyle({
    Hero: {
      label: 'Hero banner',
      fields: {
        title: { type: 'text', label: 'Heading' },
        subtitle: { type: 'textarea', label: 'Text' },
        buttonLabel: { type: 'text', label: 'Button label' },
        buttonLink: { type: 'text', label: 'Button link (#/collections/all)' },
        button2Label: { type: 'text', label: 'Second button label' },
        button2Link: { type: 'text', label: 'Second button link' },
        imageUrl: { type: 'text', label: 'Background image URL' },
        modelUrl: { type: 'text', label: '3D background (.glb link or Spline link)' },
        height: { type: 'radio', label: 'Height', options: opts('small', 'medium', 'large') },
        align: { type: 'radio', label: 'Alignment', options: opts('left', 'center', 'right') },
        position: { type: 'radio', label: 'Vertical position', options: opts('top', 'middle', 'bottom') },
        contentWidth: { type: 'radio', label: 'Text width', options: opts('narrow', 'medium', 'wide') },
        overlay: { type: 'select', label: 'Image darkening', options: [{ label: 'Default', value: '' }, ...opts('none', 'light', 'medium', 'strong')] },
        textColor: { type: 'text', label: 'Text color' },
      },
      defaultProps: {
        title: 'Welcome to our store',
        subtitle: 'Discover our latest collection.',
        buttonLabel: 'Shop all',
        buttonLink: '#/collections/all',
        imageUrl: '',
        modelUrl: '',
        height: 'medium',
        align: 'center',
        position: 'middle',
        contentWidth: 'medium',
        overlay: '',
        textColor: '',
      },
      render: (p) => {
        const img = safeSrc(p.imageUrl)
        const shade = HERO_OVERLAY[p.overlay as string]
        const look: Record<string, string> = {}
        if (shade !== undefined) look['--sec-overlay'] = `rgba(0,0,0,${shade})`
        if (hex(p.textColor)) look.color = hex(p.textColor)!
        const model = modelSrc(p.modelUrl)
        const scene = model ? undefined : splineSrc(p.modelUrl)
        return (
          <section
            className={`sec-hero h-${p.height} a-${p.align} v-${p.position ?? 'middle'} cw-${p.contentWidth ?? 'medium'}${img ? ' has-image' : ''}${model || scene ? ' has-3d' : ''}`}
            style={{ ...look, ...(img ? { backgroundImage: `linear-gradient(var(--sec-overlay),var(--sec-overlay)), url("${cdn(img, screenWidth())}")` } : {}) } as CSSProperties}
          >
            {model || scene ? (
              <div className="sec-hero-3d">
                {model ? <ModelViewer src={model} alt={str(p.title)} interactive={!ctx.editor} /> : null}
                {scene ? <iframe src={scene} title="3D" sandbox="allow-scripts allow-same-origin" loading="lazy" tabIndex={-1} /> : null}
              </div>
            ) : null}
            <div>
              <h1>{p.title}</h1>
              {p.subtitle ? <p>{p.subtitle}</p> : null}
              {p.buttonLabel || p.button2Label ? (
                <div className="sec-btns">
                  <Button label={p.buttonLabel} href={p.buttonLink} light={Boolean(img)} />
                  <Button label={p.button2Label} href={p.button2Link} light={Boolean(img)} second />
                </div>
              ) : null}
            </div>
            {imageTool(p.id)}
          </section>
        )
      },
    },

    ImageWithText: {
      label: 'Image with text',
      fields: {
        imageUrl: { type: 'text', label: 'Image URL' },
        title: { type: 'text', label: 'Heading' },
        text: { type: 'textarea', label: 'Text' },
        buttonLabel: { type: 'text', label: 'Button label' },
        buttonLink: { type: 'text', label: 'Button link' },
        imagePosition: { type: 'radio', label: 'Image position', options: opts('left', 'right') },
      },
      defaultProps: {
        imageUrl: '',
        title: 'Our story',
        text: 'Tell customers about your brand, materials or how you make your products.',
        buttonLabel: '',
        buttonLink: '',
        imagePosition: 'left',
      },
      render: (p) => (
        <section className={`sec-iwt img-${p.imagePosition}`}>
          <div className="sec-iwt-media">
            {safeSrc(p.imageUrl) ? <Img src={safeSrc(p.imageUrl)} alt={altOf(p)} /> : null}
            {imageTool(p.id)}
          </div>
          <div className="sec-iwt-text">
            <h2>{p.title}</h2>
            {paragraphs(p.text)}
            <Button label={p.buttonLabel} href={p.buttonLink} />
          </div>
        </section>
      ),
    },

    RichText: {
      label: 'Rich text',
      fields: {
        heading: { type: 'text', label: 'Heading' },
        text: { type: 'textarea', label: 'Text (blank line = new paragraph)' },
        align: { type: 'radio', label: 'Alignment', options: opts('left', 'center') },
      },
      defaultProps: { heading: 'Talk about your brand', text: 'Share information about your brand with customers.', align: 'center' },
      render: (p) => (
        <section className={`sec-rich a-${p.align}`}>
          {p.heading ? <h2>{p.heading}</h2> : null}
          {paragraphs(p.text)}
        </section>
      ),
    },

    ProductGrid: {
      label: 'Product grid',
      fields: {
        title: { type: 'text', label: 'Heading' },
        collection: { type: 'select', label: 'Collection', options: collectionOptions },
        limit: { type: 'number', label: 'Products to show', min: 1, max: 24 },
        columns: { type: 'radio', label: 'Columns', options: [2, 3, 4].map((n) => ({ label: String(n), value: n })) },
        layout: { type: 'radio', label: 'Layout', options: [{ label: 'Grid', value: 'grid' }, { label: 'Scroll sideways', value: 'scroll' }] },
        cardStyle: { type: 'select', label: 'Card style', options: opts('plain', 'bordered', 'shadow', 'centered') },
        imageRatio: { type: 'select', label: 'Image shape', options: opts('square', 'portrait', 'landscape', 'tall') },
        showPrice: { type: 'radio', label: 'Show price', options: opts('on', 'off') },
        cardButton: { type: 'text', label: 'Button on each card (empty = none)' },
        buttonLabel: { type: 'text', label: '"View all" link text (empty = none)' },
      },
      defaultProps: { title: 'Featured products', collection: 'all', limit: 8, columns: 4, layout: 'grid', cardStyle: 'plain', imageRatio: 'square', showPrice: 'on', cardButton: '', buttonLabel: '' },
      render: (p) => {
        const list = ctx.products
          .filter((x) => p.collection === 'all' || x.collections.some((c) => c.collection.slug === p.collection))
          // product template: "you may also like" should not list the product being viewed
          .filter((x) => x.id !== ctx.current?.product?.id)
          .slice(0, Math.max(1, Math.min(24, Number(p.limit) || 8)))
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            {list.length === 0 ? <p className="sec-muted">{(ctx.t ?? String)('No products in this collection yet.')}</p> : null}
            <div
              className={`sec-grid cols-${p.columns}${p.layout === 'scroll' ? ' layout-scroll' : ''} cs-${p.cardStyle ?? 'plain'} ir-${p.imageRatio ?? 'square'}${p.showPrice === 'off' ? ' no-price' : ''}`}
              style={{ '--cols': Number(p.columns) || 4 } as CSSProperties}
            >
              {list.map((x) =>
                p.cardButton ? (
                  <div key={x.id} className="sec-pcard">
                    {card(x)}
                    <a className="sec-btn" href={`#/products/${x.id}`}>{txt(p.cardButton)}</a>
                  </div>
                ) : (
                  card(x)
                ),
              )}
              {ctx.productTools?.(undefined, String(p.collection))}
            </div>
            {p.buttonLabel ? (
              <div className="sec-more">
                <Button label={txt(p.buttonLabel)} href={`#/collections/${encodeURIComponent(String(p.collection || 'all'))}`} />
              </div>
            ) : null}
          </section>
        )
      },
    },

    // one product of the store with its price and a buy button (product landing pages, "AI: page for a product")
    FeaturedProduct: {
      label: 'Featured product',
      fields: {
        product: { type: 'select', label: 'Product', options: [{ label: '—', value: '' }, ...ctx.products.map((x) => ({ label: x.name, value: x.id }))] },
        title: { type: 'text', label: 'Heading (empty = product name)' },
        text: { type: 'textarea', label: 'Text (empty = product description)' },
        buttonLabel: { type: 'text', label: 'Button text' },
        imagePosition: { type: 'radio', label: 'Image position', options: opts('left', 'right') },
      },
      defaultProps: { product: '', title: '', text: '', buttonLabel: 'Buy now', imagePosition: 'left' },
      render: (p) => {
        const product = ctx.products.find((x) => x.id === p.product)
        if (!product) return hint('Pick a product in the block settings.')
        const image = product.images[0]
        const price = Math.min(...product.variants.map((v) => Number(v.price)))
        const text = p.text || product.description?.slice(0, 300)
        const view = (
          <section className={`sec-block sec-iwt img-${p.imagePosition === 'right' ? 'right' : 'left'}`}>
            <div className="sec-iwt-media">
              {image ? <Img src={safeSrc(image.url)} alt={image.alt ?? product.name} sizes="(max-width: 750px) 100vw, 50vw" /> : null}
            </div>
            <div className="sec-iwt-text">
              <h2>{txt(p.title) || product.name}</h2>
              <p className="sec-price">{Number.isFinite(price) ? ctx.money(price) : ''}</p>
              {text ? <p>{txt(text)}</p> : null}
              {p.buttonLabel ? <Button label={txt(p.buttonLabel)} href={`#/products/${product.id}`} /> : null}
            </div>
          </section>
        )
        return ctx.productTools ? (
          <div className="sec-card-tools">
            {view}
            {ctx.productTools(product)}
          </div>
        ) : view
      },
    },

    CollectionList: {
      label: 'Collection list',
      fields: {
        title: { type: 'text', label: 'Heading' },
        columns: { type: 'radio', label: 'Columns', options: [2, 3, 4].map((n) => ({ label: String(n), value: n })) },
      },
      defaultProps: { title: 'Collections', columns: 3 },
      render: (p) => (
        <section className="sec-block">
          {p.title ? <h2>{p.title}</h2> : null}
          {ctx.collections.length === 0 ? <p className="sec-muted">{(ctx.t ?? String)('No collections yet.')}</p> : null}
          <div className={`sec-grid cols-${p.columns}`}>
            {ctx.collections.map((c) => {
              const image = ctx.products.find((x) => x.images[0] && x.collections.some((y) => y.collection.id === c.id))?.images[0]
              return (
                <a className="sec-card" key={c.id} href={`#/collections/${c.slug}`}>
                  <div className="sec-card-media">{image ? <Img src={safeSrc(image.url)} alt="" sizes={CARD_SIZES} /> : <span>{c.name}</span>}</div>
                  <strong>{c.name} →</strong>
                </a>
              )
            })}
          </div>
        </section>
      ),
    },

    Banner: {
      label: 'Announcement banner',
      fields: {
        text: { type: 'text', label: 'Text' },
        link: { type: 'text', label: 'Link (optional)' },
        tone: { type: 'radio', label: 'Color', options: opts('dark', 'accent', 'light') },
      },
      defaultProps: { text: 'Free shipping on orders over 500.000₫', link: '', tone: 'dark' },
      render: (p) => {
        const href = safeHref(p.link)
        return <div className={`sec-banner t-${p.tone}`}>{href ? <a href={href}>{p.text}</a> : p.text}</div>
      },
    },

    // Nested blocks (Shopify "theme blocks"): a grid whose cells are other blocks.
    // In Puck p.items is a drop zone component; renderPage passes an equivalent one.
    Columns: {
      label: 'Multicolumn',
      fields: {
        heading: { type: 'text', label: 'Heading' },
        columns: { type: 'radio', label: 'Columns', options: [2, 3, 4].map((n) => ({ label: String(n), value: n })) },
        mobileColumns: { type: 'radio', label: 'Phone: columns', options: [1, 2].map((n) => ({ label: String(n), value: n })) },
        items: { type: 'slot', label: 'Blocks', allow: [...NESTED_TYPES, ...Object.keys(apps)] },
      },
      defaultProps: {
        heading: 'Why shop with us',
        columns: 3,
        mobileColumns: 1,
        items: [
          { type: 'Card', props: { title: 'Free shipping', text: 'On every order over 500.000₫.' } },
          { type: 'Card', props: { title: 'Easy returns', text: 'Change your mind within 7 days.' } },
          { type: 'Card', props: { title: 'Made with care', text: 'Small batches, checked by hand.' } },
        ],
      },
      render: (p) => {
        const Items = p.items
        return (
          <section className="sec-block sec-cols">
            {p.heading ? <h2>{p.heading}</h2> : null}
            <Items className={`sec-cols-grid cols-${p.columns}${p.mobileColumns === 2 ? ' m-2' : ''}`} />
          </section>
        )
      },
    },

    Card: {
      label: 'Card',
      fields: {
        imageUrl: { type: 'text', label: 'Image URL' },
        title: { type: 'text', label: 'Heading' },
        text: { type: 'textarea', label: 'Text' },
        buttonLabel: { type: 'text', label: 'Button label' },
        buttonLink: { type: 'text', label: 'Button link' },
      },
      defaultProps: { imageUrl: '', title: 'Card heading', text: 'A short line about this.', buttonLabel: '', buttonLink: '' },
      render: (p) => (
        <div className="sec-card-block">
          {safeSrc(p.imageUrl) ? <Img src={safeSrc(p.imageUrl)} alt={altOf(p)} /> : null}
          {imageTool(p.id)}
          {p.title ? <h3>{p.title}</h3> : null}
          {paragraphs(p.text)}
          <Button label={p.buttonLabel} href={p.buttonLink} />
        </div>
      ),
    },

    // Basic elements (Elementor / Webflow): one thing each, alone on the page or stacked in a Row's columns
    Heading: {
      label: 'Heading',
      fields: {
        text: { type: 'text', label: 'Text' },
        size: { type: 'radio', label: 'Size', options: opts('large', 'medium', 'small') },
        align: { type: 'radio', label: 'Align', options: opts('left', 'center', 'right') },
      },
      defaultProps: { text: 'Your heading', size: 'large', align: 'left' },
      render: (p) => {
        const Tag = p.size === 'small' ? 'h4' : p.size === 'medium' ? 'h3' : 'h2'
        return <Tag className={`sec-el sec-heading s-${p.size} a-${p.align}`}>{txt(p.text)}</Tag>
      },
    },

    Button: {
      label: 'Button',
      fields: {
        buttonLabel: { type: 'text', label: 'Label' },
        buttonLink: { type: 'text', label: 'Link (#/collections/all)' },
        variant: { type: 'radio', label: 'Look', options: opts('solid', 'outline') },
        align: { type: 'radio', label: 'Align', options: opts('left', 'center', 'right') },
      },
      defaultProps: { buttonLabel: 'Shop now', buttonLink: '#/collections/all', variant: 'solid', align: 'left' },
      render: (p) => {
        const href = safeHref(p.buttonLink)
        return (
          <div className={`sec-el a-${p.align}`}>
            {href ? <a className={`sec-btn${p.variant === 'outline' ? ' outline' : ''}`} href={href}>{txt(p.buttonLabel)}</a> : null}
          </div>
        )
      },
    },

    Image: {
      label: 'Image',
      fields: {
        imageUrl: { type: 'text', label: 'Image URL' },
        alt: { type: 'text', label: 'Alt text (what the image shows)' },
        caption: { type: 'text', label: 'Caption (optional)' },
        link: { type: 'text', label: 'Link (optional)' },
        ratio: { type: 'select', label: 'Shape', options: [{ label: 'Original', value: 'auto' }, { label: 'Square', value: 'square' }, { label: 'Landscape 4:3', value: 'landscape' }, { label: 'Wide 16:9', value: 'wide' }, { label: 'Portrait 3:4', value: 'portrait' }] },
        width: { type: 'radio', label: 'Width', options: opts('full', 'medium', 'small') },
        effect: { type: 'select', label: '3D effect', options: [{ label: 'None', value: 'none' }, { label: 'Tilt toward the mouse', value: 'tilt' }, { label: 'Float', value: 'float' }, { label: 'Turn while scrolling', value: 'turn' }] },
      },
      defaultProps: { imageUrl: '', alt: '', caption: '', link: '', ratio: 'auto', width: 'full', effect: 'none' },
      render: (p) => {
        const src = safeSrc(p.imageUrl)
        const img = src ? <Img src={src} alt={str(p.alt)} /> : <div className="sec-placeholder" />
        const href = safeHref(p.link)
        return (
          <figure className={`sec-el sec-image r-${p.ratio} w-${p.width}${['tilt', 'float', 'turn'].includes(p.effect) ? ` e-${p.effect}` : ''}`}>
            {imageTool(p.id)}
            {href ? <a href={href}>{img}</a> : img}
            {txt(p.caption) ? <figcaption className="sec-muted">{txt(p.caption)}</figcaption> : null}
          </figure>
        )
      },
    },

    Divider: {
      label: 'Divider',
      fields: {
        look: { type: 'radio', label: 'Line', options: opts('solid', 'dashed', 'dotted') },
        width: { type: 'radio', label: 'Width', options: opts('full', 'short') },
      },
      defaultProps: { look: 'solid', width: 'full' },
      render: (p) => <hr className={`sec-el sec-divider l-${p.look} w-${p.width}`} />,
    },

    // Row of 1-4 columns, each its own stack of blocks (Elementor container / Webflow grid)
    Row: {
      label: 'Columns layout',
      fields: {
        columns: { type: 'radio', label: 'Columns', options: [1, 2, 3, 4].map((n) => ({ label: String(n), value: n })) },
        ratio: { type: 'select', label: 'Column widths', options: [{ label: 'Equal', value: 'equal' }, { label: 'First column wide (2/3)', value: 'wide-first' }, { label: 'Last column wide (2/3)', value: 'wide-last' }, { label: 'First column extra wide (3/4)', value: 'xwide-first' }, { label: 'Last column extra wide (3/4)', value: 'xwide-last' }, { label: 'Middle columns wide (1-2-1)', value: 'wide-middle' }] },
        valign: { type: 'radio', label: 'Vertical align', options: opts('top', 'center', 'bottom') },
        mobileColumns: { type: 'radio', label: 'Phone: columns', options: [1, 2].map((n) => ({ label: String(n), value: n })) },
        mobileOrder: { type: 'radio', label: 'Phone: order', options: [{ label: 'Normal', value: 'normal' }, { label: 'Last column first', value: 'reverse' }] },
        ...Object.fromEntries(COLUMN_SLOTS.map((key, i) => [key, { type: 'slot', label: `Column ${i + 1}`, allow: [...SIDEBAR_MAIN_TYPES, ...Object.keys(apps)] }])),
      },
      defaultProps: {
        columns: 2,
        ratio: 'equal',
        valign: 'center',
        mobileColumns: 1,
        mobileOrder: 'normal',
        c1: [
          { type: 'Heading', props: { text: 'Made by hand, in small batches', size: 'large', align: 'left' } },
          { type: 'RichText', props: { heading: '', text: 'Tell your story here: who you are, what you make and why it is worth it.', align: 'left' } },
          { type: 'Button', props: { buttonLabel: 'Shop now', buttonLink: '#/collections/all', variant: 'solid', align: 'left' } },
        ],
        c2: [{ type: 'Image', props: { imageUrl: '', alt: '', caption: '', link: '', ratio: 'landscape', width: 'full' } }],
        c3: [],
        c4: [],
      },
      render: (p) => {
        const n = Math.min(4, Math.max(1, Number(p.columns) || 2))
        const widths = Array.from({ length: n }, (_, i) => {
          const first = i === 0, last = i === n - 1
          if ((p.ratio === 'xwide-first' && first) || (p.ratio === 'xwide-last' && last)) return 3
          return (p.ratio === 'wide-first' && first) || (p.ratio === 'wide-last' && last) || (p.ratio === 'wide-middle' && !first && !last) ? 2 : 1
        })
        return (
          <section className={`sec-row v-${p.valign} m-${p.mobileColumns === 2 ? 2 : 1}${p.mobileOrder === 'reverse' ? ' m-reverse' : ''}`} style={{ '--sec-cols': widths.map((w) => `minmax(0, ${w}fr)`).join(' ') } as CSSProperties}>
            {COLUMN_SLOTS.slice(0, n).map((key) => {
              const Col = p[key]
              return Col ? <Col key={key} className="sec-col" /> : null
            })}
          </section>
        )
      },
    },

    // Main column + a narrower side column (menu, filters, contact box...), optionally sticky while scrolling
    Sidebar: {
      label: 'Sidebar layout',
      fields: {
        sidePosition: { type: 'radio', label: 'Sidebar side', options: opts('left', 'right') },
        sideWidth: { type: 'radio', label: 'Sidebar width', options: opts('narrow', 'medium', 'wide') },
        sticky: { type: 'radio', label: 'Sidebar stays in view when scrolling', options: opts('on', 'off') },
        sideBox: { type: 'radio', label: 'Sidebar background', options: opts('none', 'surface', 'border') },
        mobileOrder: { type: 'radio', label: 'Phone: sidebar', options: [{ label: 'After the content', value: 'after' }, { label: 'Before the content', value: 'before' }] },
        main: { type: 'slot', label: 'Main content', allow: [...SIDEBAR_MAIN_TYPES, ...Object.keys(apps)] },
        side: { type: 'slot', label: 'Sidebar', allow: [...NESTED_TYPES, ...Object.keys(apps)] },
      },
      defaultProps: {
        sidePosition: 'left',
        sideWidth: 'medium',
        sticky: 'on',
        sideBox: 'surface',
        mobileOrder: 'after',
        side: [
          { type: 'Heading', props: { text: 'About us', size: 'small', align: 'left' } },
          { type: 'RichText', props: { heading: '', text: 'A few lines about the shop, opening hours or a promo.', align: 'left' } },
          { type: 'Button', props: { buttonLabel: 'Shop all', buttonLink: '#/collections/all', variant: 'solid', align: 'left' } },
        ],
        main: [{ type: 'ProductGrid', props: { title: 'Featured products', collection: 'all', limit: 6, columns: 3, layout: 'grid' } }],
      },
      render: (p) => {
        const Main = p.main
        const Side = p.side
        return (
          <section className={`sec-sidebar s-${p.sidePosition} sw-${p.sideWidth}${p.sticky === 'off' ? '' : ' sticky'} sb-${p.sideBox} m-${p.mobileOrder}`}>
            {Main ? <Main className="sec-col sec-sidebar-main" /> : null}
            {Side ? <Side className="sec-col sec-sidebar-side" /> : null}
          </section>
        )
      },
    },

    FAQ: {
      label: 'FAQ',
      fields: {
        title: { type: 'text', label: 'Heading' },
        items: {
          type: 'array',
          label: 'Questions',
          arrayFields: { question: { type: 'text', label: 'Question' }, answer: { type: 'textarea', label: 'Answer' } },
          defaultItemProps: { question: 'New question', answer: 'The answer.' },
          getItemSummary: (item) => str(item?.question) || 'Question',
        },
      },
      defaultProps: {
        title: 'Frequently asked questions',
        items: [
          { question: 'How long does delivery take?', answer: 'Usually 2 to 4 days in big cities.' },
          { question: 'Can I return a product?', answer: 'Yes, within 7 days if it is unused.' },
        ],
      },
      render: (p) => (
        <section className="sec-block sec-faq">
          {p.title ? <h2>{p.title}</h2> : null}
          {items(p.items).map((item, i) => (
            <details key={i} open={i === 0}>
              <summary>{txt(item.question)}</summary>
              {paragraphs(item.answer)}
            </details>
          ))}
        </section>
      ),
    },

    Testimonials: {
      label: 'Testimonials',
      fields: {
        title: { type: 'text', label: 'Heading' },
        items: {
          type: 'array',
          label: 'Quotes',
          arrayFields: { quote: { type: 'textarea', label: 'Quote' }, name: { type: 'text', label: 'Name' }, role: { type: 'text', label: 'Role (optional)' } },
          defaultItemProps: { quote: 'Lovely products and quick delivery.', name: 'Customer', role: '' },
          getItemSummary: (item) => str(item?.name) || 'Quote',
        },
        columns: { type: 'radio', label: 'Columns', options: [1, 2, 3].map((n) => ({ label: String(n), value: n })) },
      },
      defaultProps: {
        title: 'What our customers say',
        items: [
          { quote: 'Beautiful quality, I keep coming back.', name: 'Lan Anh', role: 'Hà Nội' },
          { quote: 'Fast delivery and the packaging was lovely.', name: 'Minh Tú', role: 'TP.HCM' },
          { quote: 'Exactly as in the photos. Will order again.', name: 'Quốc Bảo', role: 'Đà Nẵng' },
        ],
        columns: 3,
      },
      render: (p) => (
        <section className="sec-block">
          {p.title ? <h2>{p.title}</h2> : null}
          <div className={`sec-grid cols-${p.columns}`}>
            {items(p.items, 12).map((item, i) => (
              <figure key={i} className="sec-quote">
                <blockquote>{txt(item.quote)}</blockquote>
                <figcaption>
                  <strong>{txt(item.name)}</strong>
                  {txt(item.role) ? <span> · {txt(item.role)}</span> : null}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ),
    },

    Gallery: {
      label: 'Image gallery',
      fields: {
        title: { type: 'text', label: 'Heading' },
        images: {
          type: 'array',
          label: 'Images',
          arrayFields: { imageUrl: { type: 'text', label: 'Image URL' }, caption: { type: 'text', label: 'Caption (optional)' } },
          defaultItemProps: { imageUrl: '', caption: '' },
          getItemSummary: (item, i) => str(item?.caption) || `Image ${(i ?? 0) + 1}`,
        },
        columns: { type: 'radio', label: 'Columns', options: [2, 3, 4].map((n) => ({ label: String(n), value: n })) },
      },
      defaultProps: { title: '', images: [{ imageUrl: '', caption: '' }, { imageUrl: '', caption: '' }, { imageUrl: '', caption: '' }], columns: 3 },
      render: (p) => {
        // empty slots fall back to product photos, so a fresh gallery already looks like the shop
        const photos = ctx.products.flatMap((x) => x.images.slice(0, 1))
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            <div className={`sec-grid cols-${p.columns}`}>
              {items(p.images).map((item, i) => {
                const src = safeSrc(item.imageUrl) ?? safeSrc(photos[i]?.url)
                return (
                  <figure key={i} className="sec-gallery-item">
                    {src ? <Img src={src} alt={str(item.caption)} /> : <div className="sec-placeholder" />}
                    {imageTool(p.id, 'imageUrl', { key: 'images', index: i })}
                    {txt(item.caption) ? <figcaption>{txt(item.caption)}</figcaption> : null}
                  </figure>
                )
              })}
            </div>
          </section>
        )
      },
    },

    Video: {
      label: 'Video',
      fields: {
        title: { type: 'text', label: 'Heading' },
        url: { type: 'text', label: 'YouTube or Vimeo link' },
        caption: { type: 'text', label: 'Caption (optional)' },
      },
      defaultProps: { title: '', url: '', caption: '' },
      render: (p) => {
        const src = videoEmbed(p.url)
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            {src ? (
              <div className="sec-video">
                <iframe src={src} title={str(p.caption) || 'Video'} allow="encrypted-media; picture-in-picture; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation" loading="lazy" />
              </div>
            ) : (
              hint('Paste a YouTube or Vimeo link.')
            )}
            {txt(p.caption) ? <p className="sec-muted">{txt(p.caption)}</p> : null}
          </section>
        )
      },
    },

    Model3D: {
      label: '3D model',
      fields: {
        title: { type: 'text', label: 'Heading' },
        text: { type: 'textarea', label: 'Text' },
        modelUrl: { type: 'text', label: '3D file link (.glb / .gltf)' },
        layout: { type: 'radio', label: 'Layout', options: opts('left', 'right', 'full') },
        autoRotate: { type: 'radio', label: 'Auto-rotate', options: [{ label: 'On', value: 'on' }, { label: 'Off', value: 'off' }] },
        buttonLabel: { type: 'text', label: 'Button label' },
        buttonLink: { type: 'text', label: 'Button link' },
      },
      defaultProps: {
        title: 'See it from every side',
        text: 'Drag to turn the model, scroll to zoom. On a phone, tap the AR button to place it in your room.',
        modelUrl: SAMPLE_MODEL,
        layout: 'left',
        autoRotate: 'on',
        buttonLabel: '',
        buttonLink: '',
      },
      render: (p) => {
        const src = modelSrc(p.modelUrl)
        return (
          <section className={`sec-block sec-3d l-${p.layout}`}>
            <div className="sec-3d-stage">
              {src
                ? <ModelViewer src={src} alt={str(p.title) || '3D model'} interactive={!ctx.editor} rotate={p.autoRotate !== 'off'} />
                : hint('Paste a link to a .glb or .gltf file.')}
            </div>
            <div className="sec-3d-text">
              {p.title ? <h2>{p.title}</h2> : null}
              {paragraphs(p.text)}
              <Button label={p.buttonLabel} href={p.buttonLink} />
            </div>
          </section>
        )
      },
    },

    Spline3D: {
      label: '3D scene (Spline)',
      fields: {
        title: { type: 'text', label: 'Heading' },
        url: { type: 'text', label: 'Spline link (my.spline.design/...)' },
        height: { type: 'radio', label: 'Height', options: opts('small', 'medium', 'large') },
      },
      defaultProps: { title: '', url: '', height: 'medium' },
      render: (p) => {
        const src = splineSrc(p.url)
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            {src ? (
              <div className={`sec-spline h-${p.height}`}>
                <iframe src={src} title={str(p.title) || '3D scene'} sandbox="allow-scripts allow-same-origin" loading="lazy" />
              </div>
            ) : (
              hint('In Spline: Export → Code export → Public URL, then paste the my.spline.design link here.')
            )}
          </section>
        )
      },
    },

    LogoList: {
      label: 'Logo list',
      fields: {
        title: { type: 'text', label: 'Heading' },
        items: {
          type: 'array',
          label: 'Logos',
          arrayFields: { imageUrl: { type: 'text', label: 'Image URL' }, name: { type: 'text', label: 'Name' }, link: { type: 'text', label: 'Link (optional)' } },
          defaultItemProps: { imageUrl: '', name: 'Partner', link: '' },
          getItemSummary: (item) => str(item?.name) || 'Logo',
        },
      },
      defaultProps: { title: 'As seen in', items: [{ imageUrl: '', name: 'Partner 1', link: '' }, { imageUrl: '', name: 'Partner 2', link: '' }, { imageUrl: '', name: 'Partner 3', link: '' }] },
      render: (p) => (
        <section className="sec-block">
          {p.title ? <h2>{p.title}</h2> : null}
          <div className="sec-logos">
            {items(p.items).map((item, i) => {
              const logo = safeSrc(item.imageUrl) ? <Img src={safeSrc(item.imageUrl)} alt={str(item.name)} /> : <span>{txt(item.name)}</span>
              const href = safeHref(item.link)
              return (
                <div key={i} className="sec-logo">
                  {href ? <a href={href}>{logo}</a> : logo}
                  {imageTool(p.id, 'imageUrl', { key: 'items', index: i })}
                </div>
              )
            })}
          </div>
        </section>
      ),
    },

    // Product metafields (Shopify "dynamic source"): one product's custom fields as a spec table
    ProductMetafields: {
      label: 'Product metafields',
      fields: {
        title: { type: 'text', label: 'Heading' },
        product: { type: 'select', label: 'Product', options: [{ label: 'Current product (product template)', value: '' }, ...ctx.products.map((p) => ({ label: p.name, value: p.id }))] },
        field: { type: 'select', label: 'Field', options: fieldOptions(metafields) },
      },
      defaultProps: { title: 'Specifications', product: '', field: 'all' },
      render: (p) => {
        const product = p.product ? ctx.products.find((x) => x.id === p.product) : ctx.current?.product
        return product ? specs(p.title, metafields, p.field, product.metafields) : hint('Choose a product, or use this block in the product page template.')
      },
    },

    CollectionMetafields: {
      label: 'Collection metafields',
      fields: {
        title: { type: 'text', label: 'Heading' },
        collection: { type: 'select', label: 'Collection', options: [{ label: 'Current collection (collection template)', value: '' }, ...ctx.collections.map((c) => ({ label: c.name, value: c.slug }))] },
        field: { type: 'select', label: 'Field', options: fieldOptions(collectionMetafields) },
      },
      defaultProps: { title: '', collection: '', field: 'all' },
      render: (p) => {
        const collection = p.collection ? ctx.collections.find((c) => c.slug === p.collection) : ctx.current?.collection
        return collection ? specs(p.title, collectionMetafields, p.field, collection.metafields) : hint('Choose a collection, or use this block in the collection page template.')
      },
    },

    // Template main blocks: the storefront renders its real product / collection view here
    // (gallery, variants, description / filters, sort, grid); the editor shows a preview of the sample.
    ProductMain: {
      label: 'Product information',
      fields: {},
      defaultProps: {},
      render: () => {
        if (ctx.renderMain) return <div className="sec-main">{ctx.renderMain()}</div>
        const product = ctx.current?.product
        if (!product) return hint('Product information shows here on product pages (use it in the product page template).')
        const image = product.images[0]
        const price = Math.min(...product.variants.map((v) => Number(v.price)))
        const view = (
          <section className="sec-block sec-iwt img-left">
            <div className="sec-iwt-media">
              {modelSrc(product.modelUrl) ? (
                <ModelViewer src={modelSrc(product.modelUrl)!} alt={product.name} interactive={!ctx.editor} />
              ) : image ? (
                <Img src={safeSrc(image.url)} alt={image.alt ?? product.name} sizes="(max-width: 750px) 100vw, 50vw" eager />
              ) : null}
            </div>
            <div className="sec-iwt-text">
              <h2>{product.name}</h2>
              <p>{Number.isFinite(price) ? ctx.money(price) : ''}</p>
              {product.description ? <p>{product.description.slice(0, 160)}</p> : null}
            </div>
          </section>
        )
        return ctx.productTools ? (
          <div className="sec-card-tools">
            {view}
            {ctx.productTools(product)}
          </div>
        ) : view
      },
    },

    CollectionMain: {
      label: 'Collection products',
      fields: {},
      defaultProps: {},
      render: () => {
        if (ctx.renderMain) return <div className="sec-main">{ctx.renderMain()}</div>
        const collection = ctx.current?.collection
        if (!collection) return hint('The collection title, filters and products show here (use it in the collection page template).')
        const list = ctx.products.filter((x) => x.collections.some((c) => c.collection.id === collection.id)).slice(0, 8)
        return (
          <section className="sec-block">
            <h2>{collection.name}</h2>
            <div className="sec-grid cols-4">{list.map(card)}</div>
          </section>
        )
      },
    },

    // Metaobjects: every entry of one custom content type as a card (images on top, first text as the title)
    Metaobjects: {
      label: 'Metaobjects',
      fields: {
        title: { type: 'text', label: 'Heading' },
        definition: { type: 'select', label: 'Metaobject', options: [{ label: '—', value: '' }, ...metaobjects.map((m) => ({ label: m.name, value: m.type }))] },
        columns: { type: 'radio', label: 'Columns', options: [1, 2, 3, 4].map((n) => ({ label: String(n), value: n })) },
        limit: { type: 'number', label: 'Entries to show', min: 1, max: 50 },
      },
      defaultProps: { title: '', definition: metaobjects[0]?.type ?? '', columns: 3, limit: 12 },
      render: (p) => {
        const def = metaobjects.find((m) => m.type === p.definition)
        if (!def) return hint('Choose a metaobject (create one in Settings → Custom data).')
        const entries = def.entries.slice(0, Math.max(1, Math.min(50, Number(p.limit) || 12)))
        if (entries.length === 0) return hint('This metaobject has no entries yet.')
        const titleField = def.fields.find((f) => f.type === 'TEXT')
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            <div className={`sec-grid cols-${p.columns}`}>
              {entries.map((entry) => (
                <div className="sec-card-block sec-meta" key={entry.id}>
                  {def.fields.filter((f) => f.type === 'IMAGE' && filled(entry.values[f.key])).map((f) => (
                    <FieldValue key={f.key} field={f} value={entry.values[f.key]} t={tr} />
                  ))}
                  {titleField && filled(entry.values[titleField.key]) ? <h3>{String(entry.values[titleField.key])}</h3> : null}
                  <dl className="sec-specs">
                    {def.fields.filter((f) => f !== titleField && f.type !== 'IMAGE' && filled(entry.values[f.key])).map((f) => (
                      <div key={f.key}>
                        <dt>{f.name}</dt>
                        <dd><FieldValue field={f} value={entry.values[f.key]} t={tr} /></dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          </section>
        )
      },
    },

    Slideshow: {
      label: 'Slideshow',
      fields: {
        slides: {
          type: 'array',
          label: 'Slides',
          arrayFields: {
            imageUrl: { type: 'text', label: 'Image URL' },
            title: { type: 'text', label: 'Heading' },
            text: { type: 'textarea', label: 'Text' },
            buttonLabel: { type: 'text', label: 'Button label' },
            buttonLink: { type: 'text', label: 'Button link (#/collections/all)' },
          },
          defaultItemProps: { imageUrl: '', title: 'New slide', text: '', buttonLabel: '', buttonLink: '' },
          getItemSummary: (item, i) => str(item?.title) || `Slide ${(i ?? 0) + 1}`,
        },
        height: { type: 'radio', label: 'Height', options: opts('small', 'medium', 'large') },
        autoplay: { type: 'radio', label: 'Autoplay', options: [{ label: 'Off', value: 'off' }, { label: 'On', value: 'on' }] },
      },
      defaultProps: {
        slides: [
          { imageUrl: '', title: 'New collection', text: 'Fresh arrivals for the season.', buttonLabel: 'Shop now', buttonLink: '#/collections/all' },
          { imageUrl: '', title: 'Made by hand', text: 'Small batches, careful finishing.', buttonLabel: '', buttonLink: '' },
        ],
        height: 'medium',
        autoplay: 'on',
      },
      render: (p) => {
        const photos = ctx.products.flatMap((x) => x.images.slice(0, 1))
        const slides = items(p.slides, 10).map((s, i) => {
          const src = safeSrc(s.imageUrl) ?? safeSrc(photos[i]?.url)
          return {
            node: (
              <>
                {src ? <Img src={src} alt="" eager={!i} /> : null}
                {imageTool(p.id, 'imageUrl', { key: 'slides', index: i })}
                <div className="sec-slide-text">
                  {txt(s.title) ? <h2>{txt(s.title)}</h2> : null}
                  {paragraphs(s.text)}
                  <Button label={txt(s.buttonLabel)} href={s.buttonLink} light />
                </div>
              </>
            ),
          }
        })
        return <Slideshow slides={slides} autoplay={p.autoplay === 'on'} height={str(p.height) || 'medium'} editor={ctx.editor} />
      },
    },

    Tabs: {
      label: 'Tabs',
      fields: {
        title: { type: 'text', label: 'Heading' },
        items: {
          type: 'array',
          label: 'Tabs',
          arrayFields: { title: { type: 'text', label: 'Tab title' }, text: { type: 'textarea', label: 'Text' } },
          defaultItemProps: { title: 'New tab', text: '' },
          getItemSummary: (item, i) => str(item?.title) || `Tab ${(i ?? 0) + 1}`,
        },
      },
      defaultProps: {
        title: 'Good to know',
        items: [
          { title: 'Materials', text: 'What the product is made of and where it comes from.' },
          { title: 'Care', text: 'How to keep it looking new.' },
          { title: 'Shipping', text: 'Delivery in 1-3 days. Free returns within 7 days.' },
        ],
      },
      render: (p) => (
        <section className="sec-block">
          {p.title ? <h2>{p.title}</h2> : null}
          <Tabs tabs={items(p.items, 8).map((it) => ({ title: txt(it.title), body: paragraphs(it.text) }))} />
        </section>
      ),
    },

    Lookbook: {
      label: 'Shoppable image',
      fields: {
        title: { type: 'text', label: 'Heading' },
        imageUrl: { type: 'text', label: 'Image URL' },
        spots: {
          type: 'array',
          label: 'Hotspots',
          arrayFields: {
            product: { type: 'select', label: 'Product', options: [{ label: '—', value: '' }, ...ctx.products.map((x) => ({ label: x.name, value: x.id }))] },
            label: { type: 'text', label: 'Label (when no product)' },
            x: { type: 'number', label: 'Across (%)', min: 0, max: 100 },
            y: { type: 'number', label: 'Down (%)', min: 0, max: 100 },
          },
          defaultItemProps: { product: '', label: '', x: 50, y: 50 },
          getItemSummary: (item, i) => ctx.products.find((x) => x.id === item?.product)?.name || str(item?.label) || `Hotspot ${(i ?? 0) + 1}`,
        },
      },
      defaultProps: { title: 'Shop the look', imageUrl: '', spots: [{ product: '', label: '', x: 30, y: 40 }, { product: '', label: '', x: 68, y: 62 }] },
      render: (p) => {
        const src = safeSrc(p.imageUrl) ?? safeSrc(ctx.products[0]?.images[0]?.url)
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            <div className="sec-look">
              {src ? <Img src={src} alt={str(p.title)} /> : <div className="sec-placeholder" />}
              {imageTool(p.id)}
              {items(p.spots, 12).map((s, i) => {
                // a spot with no product picked shows the shop's products in turn, so a new block is already shoppable
                const product = ctx.products.find((x) => x.id === s.product) ?? (s.product || str(s.label) ? undefined : ctx.products[i])
                const x = Math.min(100, Math.max(0, Number(s.x) || 0))
                const y = Math.min(100, Math.max(0, Number(s.y) || 0))
                return (
                  <details key={i} className={`sec-spot${x > 60 ? ' flip' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}>
                    <summary aria-label={product?.name ?? str(s.label)} />
                    <div className="sec-spot-card">{product ? plainCard(product) : <p>{str(s.label)}</p>}</div>
                  </details>
                )
              })}
            </div>
          </section>
        )
      },
    },

    BeforeAfter: {
      label: 'Before / after',
      fields: {
        title: { type: 'text', label: 'Heading' },
        beforeUrl: { type: 'text', label: 'Before image URL' },
        afterUrl: { type: 'text', label: 'After image URL' },
        beforeLabel: { type: 'text', label: 'Before label' },
        afterLabel: { type: 'text', label: 'After label' },
      },
      defaultProps: { title: 'See the difference', beforeUrl: '', afterUrl: '', beforeLabel: 'Before', afterLabel: 'After' },
      render: (p) => {
        const photos = ctx.products.flatMap((x) => x.images.slice(0, 1))
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            <Compare before={safeSrc(p.beforeUrl) ?? safeSrc(photos[0]?.url)} after={safeSrc(p.afterUrl) ?? safeSrc(photos[1]?.url)} beforeLabel={str(p.beforeLabel)} afterLabel={str(p.afterLabel)}>
              {imageTool(p.id, 'beforeUrl')}
            </Compare>
          </section>
        )
      },
    },

    Stats: {
      label: 'Numbers',
      fields: {
        title: { type: 'text', label: 'Heading' },
        items: {
          type: 'array',
          label: 'Numbers',
          arrayFields: { value: { type: 'number', label: 'Number', step: 0.1 } as Field, suffix: { type: 'text', label: 'After the number (+, %, k)' }, label: { type: 'text', label: 'Label' } },
          defaultItemProps: { value: 100, suffix: '+', label: 'Happy customers' },
          getItemSummary: (item) => `${item?.value ?? ''}${str(item?.suffix)} ${str(item?.label)}`,
        },
      },
      defaultProps: {
        title: '',
        items: [
          { value: 12000, suffix: '+', label: 'Happy customers' },
          { value: 98, suffix: '%', label: 'Would order again' },
          { value: 8, suffix: '', label: 'Years of craft' },
        ],
      },
      render: (p) => (
        <section className="sec-block">
          {p.title ? <h2>{p.title}</h2> : null}
          <div className="sec-stats">
            {items(p.items, 6).map((it, i) => (
              <div key={i}>
                <strong>
                  <CountUp value={Math.max(0, Math.round((Number(it.value) || 0) * 100) / 100)} />
                  {/^\p{L}/u.test(str(it.suffix)) ? ' ' : ''}{str(it.suffix)}{/* a word unit reads "8 năm"; +, %, k stay attached */}
                </strong>
                <span>{txt(it.label)}</span>
              </div>
            ))}
          </div>
        </section>
      ),
    },

    Features: {
      label: 'Icon list',
      fields: {
        title: { type: 'text', label: 'Heading' },
        items: {
          type: 'array',
          label: 'Items',
          arrayFields: { icon: { type: 'text', label: 'Icon (emoji)' }, title: { type: 'text', label: 'Title' }, text: { type: 'textarea', label: 'Text' } },
          defaultItemProps: { icon: '✨', title: 'New point', text: '' },
          getItemSummary: (item) => `${str(item?.icon)} ${str(item?.title)}`,
        },
        columns: { type: 'radio', label: 'Columns', options: [2, 3, 4].map((n) => ({ label: String(n), value: n })) },
      },
      defaultProps: {
        title: 'Why shop with us',
        items: [
          { icon: '🚚', title: 'Fast delivery', text: '1-3 days in the city.' },
          { icon: '↩️', title: 'Easy returns', text: 'Change your mind within 7 days.' },
          { icon: '🌿', title: 'Carefully made', text: 'Chosen and checked by hand.' },
        ],
        columns: 3,
      },
      render: (p) => (
        <section className="sec-block">
          {p.title ? <h2>{p.title}</h2> : null}
          <div className={`sec-grid sec-features cols-${p.columns}`}>
            {items(p.items, 12).map((it, i) => (
              <div key={i}>
                {str(it.icon) ? <span className="sec-feature-icon" aria-hidden>{str(it.icon).slice(0, 4)}</span> : null}
                <h3>{txt(it.title)}</h3>
                {paragraphs(it.text)}
              </div>
            ))}
          </div>
        </section>
      ),
    },

    Countdown: {
      label: 'Countdown',
      fields: {
        title: { type: 'text', label: 'Heading' },
        text: { type: 'text', label: 'Text' },
        endsAt: { type: 'text', label: 'Ends at (2026-12-31 23:59)' },
        buttonLabel: { type: 'text', label: 'Button label' },
        buttonLink: { type: 'text', label: 'Button link (#/collections/all)' },
      },
      // a week from when the block is added, so it ticks right away
      defaultProps: { title: 'Sale ends in', text: '', endsAt: `${new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)} 23:59`, buttonLabel: 'Shop the sale', buttonLink: '#/collections/all' },
      render: (p) => {
        const end = Date.parse(str(p.endsAt).trim().replace(' ', 'T'))
        if (!Number.isFinite(end)) return hint('Countdown: set "Ends at" like 2026-12-31 23:59.')
        return (
          <section className="sec-block sec-countdown">
            {p.title ? <h2>{p.title}</h2> : null}
            {p.text ? <p>{p.text}</p> : null}
            <Countdown end={end} labels={['Days', 'Hours', 'Minutes', 'Seconds'].map(tr)} doneText={tr('This offer has ended.')} />
            <Button label={p.buttonLabel} href={p.buttonLink} />
          </section>
        )
      },
    },

    // Header / footer pages (slugs in LAYOUT_SLUGS): built like any page, these two blocks carry the logo, menu and links
    SiteHeader: {
      label: 'Header: logo and menu',
      fields: {
        imageUrl: { type: 'text', label: 'Logo image URL (empty = store name)' },
        links: {
          type: 'array',
          label: 'Menu links',
          arrayFields: { label: { type: 'text', label: 'Label' }, link: { type: 'text', label: 'Link (#/collections/all)' } },
          defaultItemProps: { label: 'New link', link: '#/' },
          getItemSummary: (item) => str(item?.label) || 'Link',
        },
        collections: { type: 'radio', label: 'Add collections to the menu', options: [{ label: 'Off', value: 'off' }, { label: 'On', value: 'on' }] },
        layout: { type: 'radio', label: 'Layout', options: opts('left', 'center') },
        sticky: { type: 'radio', label: 'Stick to the top', options: [{ label: 'Off', value: 'off' }, { label: 'On', value: 'on' }] },
        search: { type: 'radio', label: 'Search box', options: [{ label: 'Off', value: 'off' }, { label: 'On', value: 'on' }] },
      },
      defaultProps: {
        imageUrl: '',
        links: [{ label: 'Home', link: '#/' }, { label: 'Catalog', link: '#/collections/all' }],
        collections: 'on',
        layout: 'left',
        sticky: 'on',
        search: 'on',
      },
      render: (p) => {
        const logo = safeSrc(p.imageUrl) ?? safeSrc(ctx.store?.logoUrl)
        const links = [
          ...items(p.links, 12).map((l) => ({ label: str(l.label), href: safeHref(l.link) })),
          ...(p.collections === 'on' ? ctx.collections.map((c) => ({ label: c.name, href: `#/collections/${c.slug}` })) : []),
        ].filter((l) => l.label && l.href)
        // the link of the page being viewed (storefront routes are #/...); renderPage runs again on each route change
        const here = typeof location === 'undefined' ? '' : location.hash || '#/'
        return (
          <header className={`sec-site-header l-${p.layout === 'center' ? 'center' : 'left'}${p.sticky === 'on' ? ' sticky' : ''}`}>
            <a className="sec-site-logo" href="#/">
              {logo ? <Img src={logo} alt={ctx.store?.name ?? ''} sizes="200px" eager /> : (ctx.store?.name ?? ctx.shop)}
            </a>
            <NavDrawer label={tr('Main menu')} closeLabel={tr('Close')}>
              {links.map((l, i) => (
                <a key={i} href={l.href} className={l.href === here ? 'active' : undefined}>
                  {l.label}
                </a>
              ))}
            </NavDrawer>
            {p.search === 'on' ? <SearchBox placeholder={tr('Search products')} /> : null}
          </header>
        )
      },
    },

    SiteFooter: {
      label: 'Footer: links and contact',
      fields: {
        about: { type: 'textarea', label: 'About the store' },
        columns: {
          type: 'array',
          label: 'Link columns',
          arrayFields: { title: { type: 'text', label: 'Column title' }, links: { type: 'textarea', label: 'Links, one per line: Label | #/link' } },
          defaultItemProps: { title: 'Help', links: 'Catalog | #/collections/all' },
          getItemSummary: (item) => str(item?.title) || 'Column',
        },
        collections: { type: 'radio', label: 'Add a column of collections', options: [{ label: 'Off', value: 'off' }, { label: 'On', value: 'on' }] },
        facebook: { type: 'text', label: 'Facebook link' },
        instagram: { type: 'text', label: 'Instagram link' },
        tiktok: { type: 'text', label: 'TikTok link' },
      },
      defaultProps: {
        about: 'Thanks for visiting. Browse the catalog to see what we have.',
        columns: [{ title: 'Help', links: 'Catalog | #/collections/all\nContact | mailto:hello@example.com' }],
        collections: 'on',
        facebook: '',
        instagram: '',
        tiktok: '',
      },
      render: (p) => {
        const columns = items(p.columns, 6).map((c): { title: ReactNode; links: Array<{ label: string; href?: string }> } => ({
          title: txt(c.title),
          links: str(c.links)
            .split('\n')
            .map((line) => line.split('|').map((x) => x.trim()))
            .map(([label, link]) => ({ label, href: safeHref(link) }))
            .filter((l) => l.label && l.href),
        }))
        if (p.collections === 'on' && ctx.collections.length) {
          columns.unshift({ title: tr('Shop'), links: ctx.collections.map((c) => ({ label: c.name, href: `#/collections/${c.slug}` })) })
        }
        const socials = (['facebook', 'instagram', 'tiktok'] as const).filter((k) => /^https:\/\//.test(str(p[k])))
        return (
          <footer className="sec-site-footer" style={{ '--footer-cols': Math.max(1, columns.length) } as CSSProperties}>
            <div>
              <strong>{ctx.store?.name ?? ctx.shop}</strong>
              {paragraphs(p.about)}
              {socials.length ? (
                <div className="sec-socials">
                  {socials.map((k) => (
                    <a key={k} href={str(p[k])} target="_blank" rel="noopener noreferrer">
                      {k[0].toUpperCase() + k.slice(1)}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
            {columns.map((c, i) => (
              <div key={i}>
                <strong>{c.title}</strong>
                {c.links.map((l, j) => (
                  <a key={j} href={l.href}>
                    {l.label}
                  </a>
                ))}
              </div>
            ))}
            <p className="sec-site-note">
              © {new Date().getFullYear()} {ctx.store?.name ?? ctx.shop}
            </p>
          </footer>
        )
      },
    },

    Map: {
      label: 'Map',
      fields: {
        title: { type: 'text', label: 'Heading' },
        address: { type: 'text', label: 'Address' },
        text: { type: 'textarea', label: 'Text (opening hours, phone)' },
        height: { type: 'radio', label: 'Height', options: opts('small', 'medium', 'large') },
      },
      defaultProps: { title: 'Visit us', address: 'Hồ Gươm, Hà Nội', text: '', height: 'medium' },
      render: (p) => {
        const address = str(p.address).trim().slice(0, 200)
        // Google Maps' keyless embed: the address only goes into the query string
        return (
          <section className="sec-block sec-map">
            {p.title ? <h2>{p.title}</h2> : null}
            {p.text ? <div className="sec-map-text">{paragraphs(p.text)}</div> : null}
            {address ? (
              <iframe className={`h-${str(p.height) || 'medium'}`} title={address} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
                src={`https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`} />
            ) : hint('Map: type an address.')}
          </section>
        )
      },
    },

    Spacer: {
      label: 'Spacer',
      fields: { size: { type: 'radio', label: 'Size', options: opts('small', 'medium', 'large') } },
      defaultProps: { size: 'medium' },
      render: (p) => <div className={`sec-spacer s-${p.size}`} aria-hidden />,
    },

    // installed apps' blocks, after the built-in ones in the editor's block list
    ...apps,
  })
  // Synced block (WordPress synced pattern): renders the saved block's current content; it is not itself styled
  all.Synced = {
    label: 'Synced block',
    fields: {
      blockId: { type: 'select', label: 'Saved block', options: [{ label: '—', value: '' }, ...(ctx.savedBlocks ?? []).map((b) => ({ label: b.name, value: b.id }))] },
    },
    defaultProps: { blockId: '' },
    render: (p) => {
      const saved = ctx.savedBlocks?.find((b) => b.id === p.blockId)
      // no synced block inside a synced block (a saved Synced would loop)
      if (!saved || saved.data.type === 'Synced') return hint('Synced block: pick a saved block (Library → Saved blocks).')
      return renderSection({ type: saved.data.type, props: { ...saved.data.props, id: p.id } }, all)
    },
  }
  return all
}

// Page-wide look (root props): colour palette + font, as CSS variables in sections.css.
// The AI service picks them from the brief (ai/service/backends.py page_style); keep the names in sync.
export const PALETTES = ['default', 'floral', 'warm', 'luxury', 'cool', 'youthful', 'bold']
// Industry -> suggested look for a new page (PagesPage). Pairs follow ui-ux-pro-max products.csv (MIT) where it has the
// industry (luxury -> elegant, kids -> playful, wellness/eco -> organic, editorial for books); the rest are our picks.
// Keep in sync with ai/service/backends.py INDUSTRY_LOOK.
export const INDUSTRY_LOOKS: Record<string, { label: string; designStyle: string; palette: string; font: string }> = {
  cafe: { label: 'Coffee, tea, bakery', designStyle: 'rustic', palette: 'warm', font: 'serif' },
  food: { label: 'Clean food, organic', designStyle: 'organic', palette: 'warm', font: 'serif' },
  flowers: { label: 'Flowers, gifts', designStyle: 'organic', palette: 'floral', font: 'serif' },
  beauty: { label: 'Cosmetics, spa', designStyle: 'elegant', palette: 'floral', font: 'serif' },
  jewelry: { label: 'Jewelry, watches, luxury', designStyle: 'elegant', palette: 'luxury', font: 'serif' },
  fashion: { label: 'Fashion', designStyle: 'bold', palette: 'default', font: 'sans' },
  streetwear: { label: 'Streetwear, Gen Z', designStyle: 'brutal', palette: 'bold', font: 'display' },
  sport: { label: 'Sports, outdoor', designStyle: 'bold', palette: 'bold', font: 'display' },
  kids: { label: 'Toys, mother and baby', designStyle: 'playful', palette: 'youthful', font: 'display' },
  books: { label: 'Books, stationery', designStyle: 'editorial', palette: 'default', font: 'serif' },
  tech: { label: 'Phones, electronics', designStyle: 'minimal', palette: 'cool', font: 'sans' },
  home: { label: 'Furniture, decor', designStyle: 'minimal', palette: 'default', font: 'sans' },
  handmade: { label: 'Handmade, crafts', designStyle: 'rustic', palette: 'warm', font: 'serif' },
  local: { label: 'Local specialties, traditional', designStyle: 'classic', palette: 'warm', font: 'serif' },
  pet: { label: 'Pets', designStyle: 'playful', palette: 'youthful', font: 'display' },
  household: { label: 'Household, appliances', designStyle: 'minimal', palette: 'cool', font: 'sans' },
  auto: { label: 'Cars, motorbikes, parts', designStyle: 'bold', palette: 'cool', font: 'sans' },
}
export const FONTS = ['sans', 'serif', 'display']
// Design style (Webflow/Squarespace "style kits"): one choice sets fonts, corners, button look, spacing and heading
// ornaments, independently of the colour palette (sections.css .ds-*). The Google font fields, Corners and
// Button shape still override it. 'modern' = the plain look. The AI picks one from the brief (backends.py page_style).
// The extra four follow ui-ux-pro-max (MIT) styles.csv: Neubrutalism, Editorial Grid / Magazine, Organic Biophilic, Exaggerated Minimalism.
export const DESIGN_STYLES = ['modern', 'minimal', 'elegant', 'rustic', 'playful', 'classic', 'brutal', 'editorial', 'organic', 'bold']
const STYLE_FONTS: Record<string, string[]> = { minimal: ['Inter'], elegant: ['Playfair Display'], playful: ['Quicksand', 'Nunito'], classic: ['Merriweather'], brutal: ['Space Grotesk'], editorial: ['Newsreader'], organic: ['Fraunces'] }
export const styleClass = (s: unknown) => (DESIGN_STYLES.includes(s as string) && s !== 'modern' ? ` ds-${s}` : '')
// Brand overrides on top of the palette (Webflow/Framer style variables): any colour, a Google font pair,
// corner radius and button shape. Empty = keep the palette's own. Only hex colours and listed fonts reach the CSS.
export const GOOGLE_FONTS = ['Be Vietnam Pro', 'Inter', 'Roboto', 'Montserrat', 'Nunito', 'Quicksand', 'Lexend', 'Oswald', 'Playfair Display', 'Lora', 'Merriweather', 'Noto Serif', 'Dancing Script', 'Space Grotesk', 'Newsreader', 'Fraunces']
const HERO_OVERLAY: Record<string, number> = { none: 0, light: 0.2, medium: 0.45, strong: 0.7 }
const RADII: Record<string, string> = { none: '0px', small: '6px', medium: '12px', large: '24px' }
const BUTTON_SHAPES: Record<string, string> = { square: '0px', rounded: '8px', pill: '999px' }
const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined)
const isLight = (c: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 160
}
const fontStack = (name: unknown, fallback: string) => (GOOGLE_FONTS.includes(name as string) ? `'${name}', ${fallback}` : undefined)
type Look = { bgImage?: unknown; bgOverlay?: unknown; brandColor?: unknown; bgColor?: unknown; textColor?: unknown; headingFont?: unknown; bodyFont?: unknown; radius?: unknown; buttonShape?: unknown }

export function lookStyle(p: Look): CSSProperties | undefined {
  const v: Record<string, string> = {}
  const brand = hex(p.brandColor), bg = hex(p.bgColor), text = hex(p.textColor)
  if (brand) Object.assign(v, { '--sec-btn': brand, '--sec-accent': brand, '--sec-btn-text': isLight(brand) ? '#121212' : '#fff', '--sec-accent-text': isLight(brand) ? '#121212' : '#fff' })
  if (bg) Object.assign(v, { '--sec-bg': bg, '--sec-surface': `color-mix(in srgb, ${text ?? (isLight(bg) ? '#000' : '#fff')} 7%, ${bg})` })
  if (text) Object.assign(v, { '--sec-text': text, '--sec-muted': `color-mix(in srgb, ${text} 65%, ${bg ?? 'transparent'})` })
  const heading = fontStack(p.headingFont, 'serif, system-ui'), body = fontStack(p.bodyFont, 'system-ui, sans-serif')
  if (body) v['--sec-body-font'] = body // headings follow it unless they have their own (or the palette's serif)
  if (heading) v['--sec-heading-font'] = heading
  const image = safeSrc(p.bgImage)
  if (image) {
    v['--sec-page-image'] = `url(${JSON.stringify(cdn(image, screenWidth()))})`
    v['--sec-page-veil'] = ({ light: '55%', strong: '88%' } as Record<string, string>)[p.bgOverlay as string] ?? '75%'
  }
  if (RADII[p.radius as string]) v['--sec-radius'] = RADII[p.radius as string]
  if (BUTTON_SHAPES[p.buttonShape as string]) v['--sec-btn-radius'] = BUTTON_SHAPES[p.buttonShape as string]
  return Object.keys(v).length ? (v as CSSProperties) : undefined
}

// <link> to Google Fonts for the chosen families (Vietnamese subset)
function FontLinks({ fonts }: { fonts: unknown[] }) {
  const names = [...new Set(fonts.filter((f): f is string => GOOGLE_FONTS.includes(f as string)))]
  if (!names.length) return null
  const href = `https://fonts.googleapis.com/css2?${names.map((n) => `family=${n.replace(/ /g, '+')}:wght@400;500;600;700`).join('&')}&subset=vietnamese&display=swap`
  return <link rel="stylesheet" href={href} /> // in place, not hoisted: the editor canvas is an iframe with its own <head>
}

const colorOpt = (label: string) => ({ type: 'text', label }) satisfies Field // the editor swaps in a colour picker
const choice = (label: string, values: string[]) => ({ type: 'select', label, options: [{ label: 'From palette', value: '' }, ...values.map((v) => ({ label: v, value: v }))] }) satisfies Field

export const pageRoot = {
  fields: {
    designStyle: { type: 'select', label: 'Design style', options: opts(...DESIGN_STYLES) },
    palette: { type: 'select', label: 'Color palette', options: opts(...PALETTES) },
    font: { type: 'radio', label: 'Font', options: opts(...FONTS) },
    brandColor: colorOpt('Brand color (buttons, accents)'),
    bgColor: colorOpt('Background color'),
    textColor: colorOpt('Text color'),
    bgImage: { type: 'text', label: 'Background image (whole page)' },
    bgOverlay: { type: 'radio', label: 'Background image veil', options: [{ label: 'Light', value: 'light' }, { label: 'Medium', value: 'medium' }, { label: 'Strong', value: 'strong' }] },
    headingFont: choice('Heading font', GOOGLE_FONTS),
    bodyFont: choice('Body font', GOOGLE_FONTS),
    radius: { type: 'select', label: 'Corners', options: [{ label: 'From palette', value: '' }, ...opts('none', 'small', 'medium', 'large')] },
    buttonShape: { type: 'radio', label: 'Button shape', options: [{ label: 'From palette', value: '' }, ...opts('square', 'rounded', 'pill')] },
    textSize: { type: 'select', label: 'Text size (16 = normal)', options: opts(...ROOT_TEXT_SIZES) },
    effects: { type: 'radio', label: '3D effects', options: [{ label: 'Off', value: 'off' }, { label: 'On', value: 'on' }] },
    // search / share preview; the storefront writes them into <title> and <meta> (pageMeta)
    seoTitle: { type: 'text', label: 'SEO title (Google, about 60 characters)' },
    seoDescription: { type: 'textarea', label: 'SEO description (about 160 characters)' },
    ogImage: { type: 'text', label: 'Share image URL (Facebook, Zalo)' },
  } satisfies Record<string, Field>,
  defaultProps: { designStyle: 'modern', palette: 'default', font: 'sans', brandColor: '', bgColor: '', textColor: '', bgImage: '', bgOverlay: 'medium', headingFont: '', bodyFont: '', radius: '', buttonShape: '', textSize: '16', effects: 'off', seoTitle: '', seoDescription: '', ogImage: '' },
  render: ({ children, palette, font, effects, textSize, designStyle, ...look }: Look & { children?: ReactNode; palette?: unknown; font?: unknown; effects?: unknown; textSize?: unknown; designStyle?: unknown }) => (
    // tiltCards always listens: Image blocks can tilt on their own; other cards only move under .fx-3d (CSS)
    <div
      className={`sec-page${effects === 'on' ? ' fx-3d' : ''}${textZoom(textSize, ROOT_TEXT_SIZES, '16') ? ' tx' : ''}${safeSrc(look.bgImage) ? ' has-bg-image' : ''} ${lookClass(palette, font)}${styleClass(designStyle)}`}
      style={textZoom(textSize, ROOT_TEXT_SIZES, '16') ? ({ ...lookStyle(look), '--sec-tx': textZoom(textSize, ROOT_TEXT_SIZES, '16') } as CSSProperties) : lookStyle(look)}
      ref={tiltCards}
    >
      <FontLinks fonts={[look.headingFont, look.bodyFont, ...(STYLE_FONTS[designStyle as string] ?? [])]} />
      {children}
    </div>
  ),
}

// <title> / description / Open Graph values of a page: its SEO fields, else the page title and the first hero
export function pageMeta(data: PageData | undefined, fallbackTitle: string) {
  const root = data?.root?.props ?? {}
  const hero = data?.content?.find((s) => s.type === 'Hero')?.props ?? {}
  return {
    title: str(root.seoTitle).trim() || fallbackTitle,
    description: (str(root.seoDescription).trim() || str(hero.subtitle)).slice(0, 300),
    image: safeSrc(root.ogImage) ?? safeSrc(hero.imageUrl) ?? '',
  }
}

// only known names reach the class list; anything else falls back to the default look.
// Also used with .sec-theme on the storefront header/footer so they match the page.
export function lookClass(palette?: unknown, font?: unknown) {
  return `p-${PALETTES.includes(palette as string) ? palette : 'default'} f-${FONTS.includes(font as string) ? font : 'sans'}`
}

// Theme settings accent colour -> the variables read by the .has-accent rule in sections.css.
// Button text turns dark on light accents so it stays readable.
export function accentVars(hex?: unknown): Record<string, string> | undefined {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return undefined
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const light = 0.299 * r + 0.587 * g + 0.114 * b > 160
  return { '--theme-accent': hex, '--theme-accent-text': light ? '#121212' : '#fff' }
}

// Storefront renderer: unknown section types (e.g. from a newer admin) are skipped.
// Slot props (child sections) become a component like Puck's, so render functions work in both.
function renderSection(section: SectionData, sections: Record<string, SectionDef>): ReactNode {
  const def = sections[section.type]
  if (!def) return null
  const props: Record<string, unknown> = { ...def.defaultProps, ...section.props }
  for (const [name, field] of Object.entries(def.fields)) {
    if (field.type !== 'slot') continue
    const children = Array.isArray(props[name]) ? (props[name] as SectionData[]) : []
    props[name] = ({ className }: { className?: string }) => (
      <div className={className}>
        {children.map((child, i) => (
          <Fragment key={child.props?.id ?? i}>{renderSection(child, sections)}</Fragment>
        ))}
      </div>
    )
  }
  return def.render(props)
}

// The page's look (palette, fonts, colours, background) when it changes any of them from the defaults, else undefined.
// The storefront passes it to the shared header/footer so they match the page being viewed.
const LOOK_KEYS = ['designStyle', 'palette', 'font', 'brandColor', 'bgColor', 'textColor', 'bgImage', 'bgOverlay', 'headingFont', 'bodyFont', 'radius', 'buttonShape', 'textSize'] as const
export function pageLook(data: PageData | undefined): Record<string, unknown> | undefined {
  const p = data?.root?.props ?? {}
  const look = Object.fromEntries(LOOK_KEYS.map((k) => [k, p[k] ?? pageRoot.defaultProps[k]]))
  return LOOK_KEYS.some((k) => look[k] !== pageRoot.defaultProps[k]) ? look : undefined
}

export function renderPage(data: PageData, sections: Record<string, SectionDef>, look?: Record<string, unknown>) {
  return pageRoot.render({
    ...data.root?.props,
    ...look,
    children: data.content.map((section, i) => <div key={section.props.id ?? i}>{renderSection(section, sections)}</div>),
  })
}

// Starting point when a store customizes its product / collection page template
export function starterTemplate(kind: keyof typeof TEMPLATE_SLUGS): PageData {
  const content =
    kind === 'product'
      ? [
          { type: 'ProductMain', props: { id: 'ProductMain-1' } },
          { type: 'ProductMetafields', props: { id: 'ProductMetafields-1', title: 'Specifications', product: '', field: 'all' } },
          { type: 'ProductGrid', props: { id: 'ProductGrid-1', title: 'You may also like', collection: 'all', limit: 4, columns: 4 } },
        ]
      : [
          { type: 'CollectionMain', props: { id: 'CollectionMain-1' } },
          { type: 'CollectionMetafields', props: { id: 'CollectionMetafields-1', title: '', collection: '', field: 'all' } },
        ]
  return { root: { props: { ...pageRoot.defaultProps } }, content }
}

// Starting point of a drag-and-drop header / footer (texts through the admin's translate function)
export function starterLayout(kind: keyof typeof LAYOUT_SLUGS, tr: (text: string) => string): PageData {
  const defs = createSections({ products: [], collections: [], money: String })
  const block = (type: string, props: Record<string, unknown> = {}) => ({ type, props: { id: `${type}-1`, ...defs[type].defaultProps, ...props } })
  const content =
    kind === 'header'
      ? [block('SiteHeader', { links: [{ label: tr('Home'), link: '#/' }, { label: tr('Catalog'), link: '#/collections/all' }] })]
      : [block('SiteFooter', {
          about: tr('Thanks for visiting. Browse the catalog to see what we have.'),
          columns: [{ title: tr('Help'), links: `${tr('Catalog')} | #/collections/all` }],
          style: { ...STYLE_DEFAULTS, background: 'surface' },
        })]
  return { root: { props: { ...pageRoot.defaultProps } }, content }
}

// Default home page offered when a store creates its first home page (props filled
// with each section's defaults so the editor form isn't empty).
export function starterHome(): PageData {
  const defs = createSections({ products: [], collections: [], money: String })
  return {
    root: { props: { ...pageRoot.defaultProps } },
    content: ['Hero', 'CollectionList', 'ProductGrid', 'RichText'].map((type) => ({
      type,
      props: { id: `${type}-1`, ...defs[type].defaultProps },
    })),
  }
}
