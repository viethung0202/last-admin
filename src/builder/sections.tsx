// SHARED FILE: identical copy in admin/src/builder/ and storefront/src/builder/.
// Edit one, copy to the other (`cp`), and keep backend/src/page/page.service.ts SECTION_TYPES in sync.
//
// Section registry for the page builder. Admin feeds it to Puck (fields = editor form,
// render = canvas preview); the storefront renders published JSON with renderPage()
// and never loads Puck. Page JSON = { root: { props }, content: [{ type, props }] }.
// Nested blocks: a 'slot' field holds child sections ({ type, props }[]) inside a prop, e.g. Columns.items.
import { Fragment, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import './sections.css'

type Item = { id: string; name: string }
export type SectionProduct = Item & {
  status?: string
  images: Array<{ url: string; alt: string | null }>
  variants: Array<{ price: string; compareAtPrice?: string | null; stock: number }>
  collections: Array<{ collection: { id: string; slug: string } }>
}
export type SectionCollection = Item & { slug: string }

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
}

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
export const NESTED_TYPES = ['Card', 'RichText', 'Banner'] // + app blocks, see appSections

// Only http(s) images and same-site / http(s) / mailto links ever reach the DOM.
const safeSrc = (url: unknown) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : undefined)
const safeHref = (url: unknown) =>
  typeof url === 'string' && /^(#\/|\/(?!\/)|https?:\/\/|mailto:)/i.test(url) ? url : undefined

const opts = (...values: string[]) => values.map((v) => ({ label: v[0].toUpperCase() + v.slice(1), value: v }))
const paragraphs = (text: unknown) =>
  String(text ?? '')
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p, i) => <p key={i}>{p}</p>)

function Button({ label, href, light }: { label?: string; href?: unknown; light?: boolean }) {
  const safe = safeHref(href)
  return label && safe ? (
    <a className={light ? 'sec-btn light' : 'sec-btn'} href={safe}>
      {label}
    </a>
  ) : null
}

// The app's page runs in a sandboxed iframe without allow-same-origin: it cannot touch the shop's
// DOM, cookies or storage. It gets its settings in the query string and may ask for a height with
// parent.postMessage({ type: 'hula:resize', height }, '*').
function AppFrame({ app, block, settings, shop }: { app: string; block: AppBlockDef; settings: Record<string, unknown>; shop?: string }) {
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
  for (const f of block.fields) url.searchParams.set(f.key, String(settings[f.key] ?? ''))
  return (
    <div className="sec-app">
      <iframe ref={ref} src={url.toString()} title={block.name} sandbox="allow-scripts allow-forms allow-popups" loading="lazy" style={{ height }} />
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
          render: (p) => <AppFrame app={app.handle} block={block} settings={p} shop={ctx.shop} />,
        },
      ]),
    ),
  )
}

function SimpleCard({ product, money }: { product: SectionProduct; money: SectionContext['money'] }) {
  const image = product.images[0]
  const price = Math.min(...product.variants.map((v) => Number(v.price)))
  return (
    <a className="sec-card" href={`#/products/${product.id}`}>
      <div className="sec-card-media">{image ? <img src={safeSrc(image.url)} alt={image.alt ?? product.name} /> : null}</div>
      <strong>{product.name}</strong>
      <span>{Number.isFinite(price) ? money(price) : ''}</span>
    </a>
  )
}

export function createSections(ctx: SectionContext): Record<string, SectionDef> {
  const collectionOptions = [
    { label: 'All products', value: 'all' },
    ...ctx.collections.map((c) => ({ label: c.name, value: c.slug })),
  ]
  const card = (p: SectionProduct) =>
    ctx.renderProduct ? <div key={p.id}>{ctx.renderProduct(p)}</div> : <SimpleCard key={p.id} product={p} money={ctx.money} />

  const apps = appSections(ctx)
  return {
    Hero: {
      label: 'Hero banner',
      fields: {
        title: { type: 'text', label: 'Heading' },
        subtitle: { type: 'textarea', label: 'Text' },
        buttonLabel: { type: 'text', label: 'Button label' },
        buttonLink: { type: 'text', label: 'Button link (#/collections/all)' },
        imageUrl: { type: 'text', label: 'Background image URL' },
        height: { type: 'radio', label: 'Height', options: opts('small', 'medium', 'large') },
        align: { type: 'radio', label: 'Alignment', options: opts('left', 'center') },
      },
      defaultProps: {
        title: 'Welcome to our store',
        subtitle: 'Discover our latest collection.',
        buttonLabel: 'Shop all',
        buttonLink: '#/collections/all',
        imageUrl: '',
        height: 'medium',
        align: 'center',
      },
      render: (p) => {
        const img = safeSrc(p.imageUrl)
        return (
          <section
            className={`sec-hero h-${p.height} a-${p.align}${img ? ' has-image' : ''}`}
            style={img ? { backgroundImage: `linear-gradient(var(--sec-overlay),var(--sec-overlay)), url("${img}")` } : undefined}
          >
            <div>
              <h1>{p.title}</h1>
              {p.subtitle ? <p>{p.subtitle}</p> : null}
              <Button label={p.buttonLabel} href={p.buttonLink} light={Boolean(img)} />
            </div>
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
          <div className="sec-iwt-media">{safeSrc(p.imageUrl) ? <img src={safeSrc(p.imageUrl)} alt={p.title ?? ''} /> : null}</div>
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
      },
      defaultProps: { title: 'Featured products', collection: 'all', limit: 8, columns: 4 },
      render: (p) => {
        const list = ctx.products
          .filter((x) => p.collection === 'all' || x.collections.some((c) => c.collection.slug === p.collection))
          .slice(0, Math.max(1, Math.min(24, Number(p.limit) || 8)))
        return (
          <section className="sec-block">
            {p.title ? <h2>{p.title}</h2> : null}
            {list.length === 0 ? <p className="sec-muted">{(ctx.t ?? String)('No products in this collection yet.')}</p> : null}
            <div className={`sec-grid cols-${p.columns}`}>{list.map(card)}</div>
          </section>
        )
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
                  <div className="sec-card-media">{image ? <img src={safeSrc(image.url)} alt="" /> : <span>{c.name}</span>}</div>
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
        items: { type: 'slot', label: 'Blocks', allow: [...NESTED_TYPES, ...Object.keys(apps)] },
      },
      defaultProps: {
        heading: 'Why shop with us',
        columns: 3,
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
            <Items className={`sec-cols-grid cols-${p.columns}`} />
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
          {safeSrc(p.imageUrl) ? <img src={safeSrc(p.imageUrl)} alt={p.title ?? ''} /> : null}
          {p.title ? <h3>{p.title}</h3> : null}
          {paragraphs(p.text)}
          <Button label={p.buttonLabel} href={p.buttonLink} />
        </div>
      ),
    },

    Spacer: {
      label: 'Spacer',
      fields: { size: { type: 'radio', label: 'Size', options: opts('small', 'medium', 'large') } },
      defaultProps: { size: 'medium' },
      render: (p) => <div className={`sec-spacer s-${p.size}`} aria-hidden />,
    },

    // installed apps' blocks, after the built-in ones in the editor's block list
    ...apps,
  }
}

// Page-wide look (root props): colour palette + font, as CSS variables in sections.css.
// The AI service picks them from the brief (ai/service/backends.py page_style); keep the names in sync.
export const PALETTES = ['default', 'floral', 'warm', 'luxury', 'cool', 'youthful', 'bold']
export const FONTS = ['sans', 'serif', 'display']
export const pageRoot = {
  fields: {
    palette: { type: 'select', label: 'Color palette', options: opts(...PALETTES) },
    font: { type: 'radio', label: 'Font', options: opts(...FONTS) },
  } satisfies Record<string, Field>,
  defaultProps: { palette: 'default', font: 'sans' },
  render: ({ children, palette, font }: { children?: ReactNode; palette?: unknown; font?: unknown }) => (
    <div className={`sec-page ${lookClass(palette, font)}`}>{children}</div>
  ),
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

export function renderPage(data: PageData, sections: Record<string, SectionDef>) {
  return pageRoot.render({
    ...data.root?.props,
    children: data.content.map((section, i) => <div key={section.props.id ?? i}>{renderSection(section, sections)}</div>),
  })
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
