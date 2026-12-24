import { useEffect, useRef, useState } from 'react'
import { apiError, apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate, formatMoney } from '../lib/format'
import type { AiJob, PageDetail, PageProps, PageSummary, Product, TemplateSummary } from '../lib/types'
import { createSections, DESIGN_STYLES, INDUSTRY_LOOKS, LAYOUT_SLUGS, PALETTES, starterHome, starterLayout, starterTemplate, TEMPLATE_SLUGS } from '../builder/sections'
import { lang, t } from '../lib/i18n'
import { AiLivePreview } from '../builder/AiLive'
import { generate } from '../builder/AiSection'
import { UploadButton } from '../lib/upload'

// "Page for one product": a fixed product-page layout; each block's copy comes from the section AI, fed the product's real facts.
// ponytail: layout is fixed (Hero, FeaturedProduct, Features, FAQ, Testimonials); a trained product-page model would pick it itself
const PRODUCT_PAGE = ['Hero', 'FeaturedProduct', 'Features', 'FAQ', 'Testimonials']
const STEP_LABEL: Record<string, string> = { Hero: 'Hero banner', Features: 'Icon list', FAQ: 'FAQ', Testimonials: 'Testimonials' }
async function productPage(slug: string, token: string, product: Product, currency: string, brief: string, step: (type: string) => void) {
  const prices = product.variants.map((v) => Number(v.price)).filter(Number.isFinite)
  const facts = [
    `Trang giới thiệu riêng cho sản phẩm "${product.name}"`,
    prices.length ? `giá ${formatMoney(Math.min(...prices), currency)}` : '',
    product.description?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400) ?? '',
    brief.trim(),
  ].filter(Boolean).join('. ')
  const defs = createSections({ products: [], collections: [], money: String })
  const link = `#/products/${product.id}`
  const content = []
  for (const type of PRODUCT_PAGE) {
    let props: Record<string, unknown> = { ...defs[type].defaultProps }
    if (type === 'FeaturedProduct') props = { ...props, product: product.id, buttonLabel: t('Buy now') }
    else {
      step(STEP_LABEL[type])
      props = { ...props, ...(await generate(slug, token, type, facts)) }
    }
    if (type === 'Hero') props = { ...props, title: product.name, buttonLabel: t('Buy now'), buttonLink: link, imageUrl: product.images[0]?.url ?? props.imageUrl }
    content.push({ type, props: { ...props, id: `${type}-1` } })
  }
  return { root: starterHome().root, content }
}

// Page Builder menu lands straight in the editor: the home page, or the page list when there is none yet
export function OpenHomeEditor({ store, token }: PageProps) {
  const query = useQuery<PageSummary[] | null>(['pages', store.slug], () => apiRequest(`/stores/${store.slug}/pages`, { token }), { initialData: null })
  useEffect(() => {
    if (!query.data) return
    const home = query.data.find((p) => p.slug === 'home')
    location.replace(home ? `#/pages/${home.id}` : '#/pagelist')
  }, [query.data])
  return <div className="empty">{query.error ?? t('Loading editor...')}</div>
}

export function PagesPage({ store, token, notify }: PageProps) {
  const base = `/stores/${store.slug}/pages`
  const [title, setTitle] = useState('')
  const [templateId, setTemplateId] = useState('')
  // new page look: industry fills style + palette + font as a suggestion; '' = keep the template's (blank page: defaults)
  const [industry, setIndustry] = useState('')
  const [style, setStyle] = useState('')
  const [palette, setPalette] = useState('')
  const pickIndustry = (key: string) => {
    setIndustry(key)
    setStyle(INDUSTRY_LOOKS[key]?.designStyle ?? '')
    setPalette(INDUSTRY_LOOKS[key]?.palette ?? '')
  }
  const [aiStyle, setAiStyle] = useState('')
  // only templates in the admin's language (every platform template exists in vi and en), picked industry first
  // ponytail: language guessed from Vietnamese letters in name + description; add a lang column to Template if it misjudges
  const inLang = (tpl: TemplateSummary) => /[à-ỹđ]/i.test(`${tpl.name} ${tpl.description ?? ''}`) === (lang === 'vi')
  const rank = (tpl: TemplateSummary) => Number(tpl.category === industry)
  const titleInput = useRef<HTMLInputElement>(null)
  // one row of cards by default, so the AI form below stays in view
  const [allTemplates, setAllTemplates] = useState(false)
  const templates = useQuery<TemplateSummary[]>(['templates'], () => apiRequest('/templates', { token }), { initialData: [] })
  const ownLang = templates.data.filter(inLang)
  const shownTemplates = ownLang.length ? ownLang : templates.data // none in this language: show them all
  // a picked industry filters the cards to its templates (none for it: all, its matches first)
  const ofIndustry = shownTemplates.filter((tpl) => tpl.category === industry)
  const cards = ofIndustry.length && !allTemplates ? ofIndustry : [...shownTemplates].sort((a, b) => rank(b) - rank(a))
  // picking a card names the page after it (if still unnamed) and brings the title + "Add page" back into view
  const pickTemplate = (tpl: TemplateSummary | null) => {
    setTemplateId(tpl?.id ?? '')
    if (tpl && !title.trim()) setTitle(tpl.name)
    titleInput.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    titleInput.current?.focus({ preventScroll: true })
  }
  const query = useQuery<PageSummary[]>(['pages', store.slug], () => apiRequest(base, { token }), { initialData: [] })

  const createMutation = useMutation<{ title: string; slug?: string; data?: unknown; templateId?: string; look?: Record<string, string> }, PageSummary>(
    (input) => apiRequest(base, { method: 'POST', token, body: JSON.stringify(input) }),
    { onSuccess: (page) => void (location.hash = `#/pages/${page.id}`), onError: notify },
  )
  const deleteMutation = useMutation<string, unknown>((id) => apiRequest(`${base}/${id}`, { method: 'DELETE', token }), {
    onSuccess: async () => {
      notify(t('Page deleted'))
      await query.refetch()
    },
    onError: notify,
  })

  // AI generation: post a brief, poll the job, then turn its result into a page with the normal create-page call.
  const [brief, setBrief] = useState('')
  const [jobId, setJobId] = useState('')
  // ví dụ brief mẫu theo ngành, nhấn vào để điền vào ô mô tả
  const EXAMPLE_BRIEFS: Array<{ label: string; brief: string }> = [
    {
      label: 'Trà sen',
      brief: 'Tiệm Trà Sen bán trà Thái Nguyên ướp gạo sen Tây Hồ, mỗi kg trà dùng một nghìn bông sen, ướp tay bảy lượt. Hơn 3000 khách, 12 năm làm trà. Khách chị Mai nói: "Pha ấm đầu đã thơm cả phòng". Ưu đãi Tết: đặt trước 25/01 tặng thiệp thư pháp. Giao toàn quốc 2–4 ngày. Địa chỉ 12 Quảng An, Tây Hồ, Hà Nội. Giọng ấm áp, cổ điển.',
    },
    {
      label: 'Cà phê specialty',
      brief: 'Mộc Coffee bán cà phê specialty Arabica từ vườn nhà ở Cầu Đất, Đà Lạt, rang mới mỗi tuần tại tiệm. Giảm 10% đơn đầu tiên. Khách anh Tùng nói: "Uống quen rồi không bỏ được". Giao nội thành trong ngày. Giọng mộc mạc, gần gũi.',
    },
    {
      label: 'Thời trang nữ',
      brief: 'Linh Studio may thời trang nữ tối giản từ vải linen và bông hữu cơ, may tại xưởng nhỏ ở Hội An, mỗi mẫu chỉ 50 chiếc. Đổi size trong 7 ngày. Có hai nhóm: sản phẩm mới và bán chạy. Giọng nhẹ nhàng, tinh tế.',
    },
    {
      label: 'Mỹ phẩm/spa',
      brief: 'Hạ Spa bán mỹ phẩm thiên nhiên tự nấu: xà phòng dầu dừa, serum nghệ, tinh dầu sả chanh, không hương liệu tổng hợp. Hơn 1500 khách quen. Các dòng: chăm sóc da mặt, tắm gội, tinh dầu. Giảm 15% đến 31/01. Giọng dịu dàng, thư thái.',
    },
    {
      label: 'Thực phẩm sạch',
      brief: 'Nông Trại Xanh giao rau củ hữu cơ từ trại 5 ha ở Mộc Châu, hái buổi sáng, giao trong ngày ở Hà Nội. Có chứng nhận hữu cơ. Các nhóm hàng: rau lá, củ quả, trái cây theo mùa. Giọng tươi vui, gần gũi.',
    },
  ]
  // fill-in frame: the [..] parts are blanks the owner replaces; submit is blocked while one is left
  const PROMPT_FRAME = `${store.name} bán [sản phẩm chính], làm [cách làm / nguyên liệu, từ đâu].
Số liệu thật (nếu có, không có thì xoá dòng này): [số năm, số khách…]
Một câu khách khen (nếu có): "[lời khen]" – [tên khách]
Ưu đãi (nếu có): [ưu đãi] đến [giờ, ngày]
Giao hàng, đổi trả: [cách giao, thời gian, chính sách]
Địa chỉ: [địa chỉ cửa hàng]
Giọng văn: [ấm áp / sang trọng / trẻ trung…]`
  const useExample = (exampleBrief: string) => {
    setBrief(exampleBrief)
    setProductId('')
  }
  const [productId, setProductId] = useState('') // '' = whole home page; 'image' = screenshot; 'page' = published page; else product
  const [reference, setReference] = useState('') // uploaded screenshot / sketch the vision model reads
  const [referenceStoreSlug, setReferenceStoreSlug] = useState('ui24413')
  const [referencePageSlug, setReferencePageSlug] = useState('mua-sen')
  const [backgroundImage, setBackgroundImage] = useState('')
  const [heroImage, setHeroImage] = useState('')
  const [storyImage, setStoryImage] = useState('')
  const [step, setStep] = useState('')
  const products = useQuery<Product[]>(['products', store.slug], () => apiRequest(`/stores/${store.slug}/products`, { token }), { initialData: [] })
  const productMutation = useMutation<Product, PageSummary>(
    async (product) => {
      const data = await productPage(store.slug, token, product, store.currency, brief, setStep)
      return apiRequest(base, { method: 'POST', token, body: JSON.stringify({ title: product.name, data }) })
    },
    {
      onSuccess: (page) => {
        notify(t('Draft ready: review it, then Publish to make it live'))
        location.hash = `#/pages/${page.id}`
      },
      onError: notify,
    },
  )
  const jobs = useQuery<AiJob[]>(['ai-jobs', store.slug], () => apiRequest(`/stores/${store.slug}/ai/pages`, { token }), { initialData: [] })
  const generateMutation = useMutation<{ brief: string; look?: string; images?: { reference?: string; background?: string; hero?: string; story?: string }; referencePage?: { storeSlug: string; pageSlug: string } }, AiJob>(
    (body) => apiRequest(`/stores/${store.slug}/ai/pages`, { method: 'POST', token, body: JSON.stringify(body) }),
    {
      onSuccess: async (job) => {
        setJobId(job.id)
        await jobs.refetch()
      },
      onError: notify,
    },
  )
  // Shoppers land on the home page (slug "home"), so an AI result always becomes the home page:
  // it goes into the draft (the live version and its history stay); publish in the editor to go live.
  // "new page" = a separate page (asks for its title; the slug comes from it), home stays untouched
  const importMutation = useMutation<AiJob & { asNew?: string }, { id: string }>(
    async (job) => {
      const full = await apiRequest<AiJob>(`/stores/${store.slug}/ai/pages/${job.id}`, { token })
      if (job.asNew) return apiRequest(base, { method: 'POST', token, body: JSON.stringify({ title: job.asNew, data: full.result }) })
      const home = query.data.find((p) => p.slug === 'home')
      if (home) {
        await apiRequest(`${base}/${home.id}/draft`, { method: 'PUT', token, body: JSON.stringify({ data: full.result }) })
        return home
      }
      return apiRequest(base, { method: 'POST', token, body: JSON.stringify({ title: 'Home', slug: 'home', data: full.result }) })
    },
    {
      onSuccess: (page) => {
        notify(t('Draft ready: review it, then Publish to make it live'))
        location.hash = `#/pages/${page.id}`
      },
      onError: notify,
    },
  )
  function useAsNew(job: AiJob) {
    const name = prompt(t('New page title'), job.brief.slice(0, 40))?.trim()
    if (name) importMutation.mutate({ ...job, asNew: name }).catch(() => undefined)
  }
  const running = jobs.data.some((j) => j.status === 'PENDING' || j.status === 'RUNNING')
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void jobs.refetch(), 2000)
    return () => clearInterval(timer)
  }, [running])

  const hasHome = query.data.some((p) => p.slug === 'home')
  const hasProduct = query.data.some((p) => p.slug === TEMPLATE_SLUGS.product)
  const hasCollection = query.data.some((p) => p.slug === TEMPLATE_SLUGS.collection)
  // the new header / footer starts with the home page's colours and font, so it matches the shop
  async function createLayout(kind: 'header' | 'footer') {
    const home = query.data.find((p) => p.slug === 'home')
    const look = home ? await apiRequest<PageDetail>(`/stores/${store.slug}/pages/${home.id}`, { token }).then((d) => (d.draft as { root?: { props?: Record<string, unknown> } }).root?.props, () => undefined) : undefined
    const data = starterLayout(kind, t)
    await createMutation.mutate({ title: t(kind === 'header' ? 'Header' : 'Footer'), slug: LAYOUT_SLUGS[kind], data: { ...data, root: { props: { ...data.root.props, ...look } } } }).catch(() => undefined)
  }
  const missingLayouts = (['header', 'footer'] as const).filter((kind) => !query.data.some((p) => p.slug === LAYOUT_SLUGS[kind]))

  return (
    <section className="page">
      <div className="page-header">
        <h2>{t('Pages')}</h2>
        <div className="row-actions">
        {!hasHome && !query.isLoading ? (
          <button
            type="button"
            disabled={createMutation.isPending}
            onClick={() => createMutation.mutate({ title: 'Home', slug: 'home', data: starterHome() }).catch(() => undefined)}
          >
            {t('Customize home page')}
          </button>
        ) : null}
        {/* templates: one page each, used for every product / collection once published */}
        {!hasProduct && !query.isLoading ? (
          <button type="button" className="secondary" disabled={createMutation.isPending} onClick={() => createMutation.mutate({ title: t('Product page'), slug: TEMPLATE_SLUGS.product, data: starterTemplate('product') }).catch(() => undefined)}>
            {t('Customize product page')}
          </button>
        ) : null}
        {!hasCollection && !query.isLoading ? (
          <button type="button" className="secondary" disabled={createMutation.isPending} onClick={() => createMutation.mutate({ title: t('Collection page'), slug: TEMPLATE_SLUGS.collection, data: starterTemplate('collection') }).catch(() => undefined)}>
            {t('Customize collection page')}
          </button>
        ) : null}
        {/* drag-and-drop header / footer: replace the Theme settings ones once published */}
        {query.isLoading ? null : missingLayouts.map((kind) => (
          <button key={kind} type="button" className="secondary" disabled={createMutation.isPending} onClick={() => void createLayout(kind)}>
            {t(kind === 'header' ? 'Customize header' : 'Customize footer')}
          </button>
        ))}
        </div>
      </div>
      <form
        className="panel new-page-form"
        onSubmit={(e) => {
          e.preventDefault()
          createMutation.mutate({
            title,
            ...(templateId ? { templateId } : {}),
            look: Object.fromEntries(Object.entries({ designStyle: style, palette, font: INDUSTRY_LOOKS[industry]?.font ?? '' }).filter(([, v]) => v)),
          }).catch(() => undefined)
        }}
      >
        <div className="inline-form">
        <input ref={titleInput} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('New page title, e.g. About us')} aria-label={t('New page title')} />
        <select value={industry} onChange={(e) => pickIndustry(e.target.value)} aria-label={t('Industry')} title={t('Industry: suggests a style and colours')}>
          <option value="">{t('Industry (suggests a look)')}</option>
          {Object.entries(INDUSTRY_LOOKS).map(([key, x]) => (
            <option key={key} value={key}>
              {t(x.label)}
            </option>
          ))}
        </select>
        <StyleSelect value={style} onChange={setStyle} empty={templateId ? t('Style: as the template') : t('Style: Modern')} />
        <select value={palette} onChange={(e) => setPalette(e.target.value)} aria-label={t('Color palette')}>
          <option value="">{templateId ? t('Colours: as the template') : t('Colours: Default')}</option>
          {PALETTES.map((x) => (
            <option key={x} value={x}>
              {t('Color palette')}: {t(styleLabel(x))}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!title.trim() || createMutation.isPending}>
          {t('Add page')}
        </button>
        </div>
        {templates.data.length ? (
          <div className="template-grid" role="radiogroup" aria-label={t('Start from template')}>
            {[null, ...cards].filter((tpl, i) => allTemplates || ofIndustry.length || i < 5 || tpl?.id === templateId).map((tpl) => {
              const id = tpl?.id ?? ''
              const look = tpl?.category ? INDUSTRY_LOOKS[tpl.category] : undefined
              return (
                <button key={id || 'blank'} type="button" role="radio" aria-checked={templateId === id} className="template-card" onClick={() => pickTemplate(tpl)}>
                  {tpl?.thumbnailUrl ? <img src={tpl.thumbnailUrl} alt="" loading="lazy" /> : <span className="template-blank">+</span>}
                  <strong>{tpl ? tpl.name : t('Blank page')}</strong>
                  <small>{look ? t(look.label) : tpl?.category ?? t('Start from scratch')}</small>
                  {tpl?.description ? <small>{tpl.description}</small> : null}
                </button>
              )
            })}
          </div>
        ) : null}
        <small className="muted">{t('Industry filters the templates below and suggests a style and colours. Style and colours are applied to the new page when you click Add page.')}</small>
        {shownTemplates.length > 4 ? (
          <button type="button" className="secondary" onClick={() => setAllTemplates(!allTemplates)}>
            {allTemplates ? t('Show fewer templates') : `${t('Show all templates')} (${shownTemplates.length})`}
          </button>
        ) : null}
      </form>
      <form
        className="panel form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          const blank = !products.data.some((x) => x.id === productId) && brief.match(/\[[^\]\n]*\]/)
          if (blank) return void notify(`${t('Fill in or delete the blank')} ${blank[0]}`)
          const product = products.data.find((x) => x.id === productId)
          if (product) return void productMutation.mutate(product).finally(() => setStep('')).catch(() => undefined)
          if (productId === 'image') return void generateMutation.mutate({ brief: brief.trim(), images: { reference } }).then(() => setBrief(''), () => undefined)
          if (productId === 'page') return void generateMutation.mutate({ brief: brief.trim(), referencePage: { storeSlug: referenceStoreSlug.trim(), pageSlug: referencePageSlug.trim() }, images: { background: backgroundImage.trim(), hero: heroImage.trim(), story: storyImage.trim() } }).then(() => setBrief(''), () => undefined)
          generateMutation.mutate({ brief, ...(aiStyle ? { look: aiStyle } : {}), images: { background: backgroundImage.trim(), hero: heroImage.trim(), story: storyImage.trim() } }).then(() => setBrief(''), () => undefined)
        }}
      >
        <h3>{t('Generate your home page with AI')}</h3>
        <label>
          {t('What to generate')}
          <select value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">{t('Home page for the whole store')}</option>
            <option value="image">{t('Home page from a reference image')}</option>
            <option value="page">{t('Page from a published reference')}</option>
            {products.data.map((x) => (
              <option key={x.id} value={x.id}>
                {t('Page for one product')}: {x.name}
              </option>
            ))}
          </select>
        </label>
        {productId === 'image' ? (
          <div className="actions">
            <UploadButton slug={store.slug} token={token} onUploaded={setReference} onError={notify} />
            {reference ? <img src={reference} alt="" style={{ height: 80, borderRadius: 6, border: '1px solid var(--border, #ddd)' }} /> : null}
            <small className="muted">{t('A screenshot of a shop you like, or a sketch of the page. The AI copies its sections and their order, then writes your own content.')}</small>
          </div>
        ) : null}
        {productId === 'page' ? (
          <div className="inline-form">
            <label>{t('Reference store slug')}<input value={referenceStoreSlug} onChange={(e) => setReferenceStoreSlug(e.target.value)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
            <label>{t('Reference page slug')}<input value={referencePageSlug} onChange={(e) => setReferencePageSlug(e.target.value)} required pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
            <small className="muted">{t('Default: Tiệm Trà Sen / Mùa sen. The reference page must be published. AI rewrites its content for your store.')}</small>
          </div>
        ) : null}
        {!productId || productId === 'page' ? (
          <div className="ai-images">
            {([
              ['Cover photo at the top of the page', 'The first big photo visitors see, behind the main title. Use your best wide product or shop photo.', heroImage, setHeroImage],
              ['Photo next to your shop story', 'Shown beside the paragraph about your shop: how you make things, where they come from. A close-up or a photo of you at work.', storyImage, setStoryImage],
              ['Faded background behind the whole page', 'Sits softly behind every section. Pick a calm, wide texture: leaves, fabric, wood.', backgroundImage, setBackgroundImage],
            ] as const).map(([label, hint, value, set]) => (
              <div key={label} className="ai-image-field">
                <label><span>{t(label)} <small className="muted">({t('optional')})</small></span><input type="url" value={value} onChange={(e) => set(e.target.value)} placeholder="https://…" /></label>
                <UploadButton slug={store.slug} token={token} onUploaded={set} onError={notify} />
                {value ? <img src={value} alt="" style={{ height: 56, borderRadius: 6, border: '1px solid var(--border, #ddd)' }} /> : null}
                <small className="muted">{t(hint)}</small>
              </div>
            ))}
            <small className="muted">{t('Leave image URLs empty to use curated photos for your store.')}</small>
          </div>
        ) : null}
        {/* ví dụ mẫu theo ngành: nhấn vào để điền ngay vào ô mô tả */}
        {productId === 'page' ? null : <div className="example-chips">
          <small className="muted">{t('Ví dụ mẫu (nhấn để dùng):')}</small>
          <button type="button" className="example-chip" onClick={() => useExample(PROMPT_FRAME)} title={PROMPT_FRAME}>
            {t('Fill-in frame')}
          </button>
          {EXAMPLE_BRIEFS.map((ex) => (
            <button
              key={ex.label}
              type="button"
              className="example-chip secondary"
              onClick={() => useExample(ex.brief)}
              title={ex.brief}
            >
              {ex.label}
            </button>
          ))}
          <small className="muted example-note">{t('Numbers and quotes in the examples are made up: replace them with your own, or the AI will put them on your page.')}</small>
        </div>}
        <label>
          {productId === 'image' ? t('Anything to add (optional)') : productId === 'page' ? t('Describe your store and the content you want') : t('Describe your store and the look you want')}
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            rows={brief.includes('\n') || brief.length > 200 ? 8 : 3}
            placeholder={t('e.g. Home page for a coffee shop, warm tone, a banner for 10% off, and a grid of our best sellers')}
          />
        </label>
        {/* mẹo viết brief để AI sinh trang đẹp hơn */}
        <div className="ai-tips">
          <small className="muted">{t('Mẹo viết brief:')}</small>
          <ul className="tips-list">
            <li>{t('Bạn bán gì, làm thế nào, nguyên liệu từ đâu (ví dụ: "trà ướp sen Tây Hồ, ướp tay bảy lượt"). Chi tiết càng cụ thể, trang càng hay.')}</li>
            <li>{t('Con số thật nếu có (số năm, số khách) và một câu khen của khách: AI chỉ thêm phần số liệu, đánh giá khi bạn đưa.')}</li>
            <li>{t('Khuyến mãi và ngày hết hạn, cách giao hàng, đổi trả, địa chỉ tiệm.')}</li>
            <li>{t('Giọng văn mong muốn: ấm áp, sang trọng, trẻ trung…')}</li>
          </ul>
        </div>
        {productId ? null : (
          <div className="look-cards" role="radiogroup" aria-label={t('Design style')}>
            <small className="muted">{t('Design style')}</small>
            {AI_LOOKS.map((l) => (
              <button type="button" key={l.id} role="radio" aria-checked={aiStyle === l.id} className={`look-card${aiStyle === l.id ? ' on' : ''}`} onClick={() => setAiStyle(l.id)}>
                <span className="look-swatch" style={{ background: l.bg, color: l.text, fontFamily: l.font }}>
                  Aa<i style={{ background: l.brand }} />
                </span>
                <b>{t(l.label)}</b>
                <small>{t(l.hint)}</small>
              </button>
            ))}
          </div>
        )}
        <div className="actions">
          <button
            type="submit"
            disabled={(productId === 'image' ? !reference : productId === 'page' ? brief.trim().length < 10 || !referenceStoreSlug.trim() || !referencePageSlug.trim() : productId ? false : brief.trim().length < 10) || generateMutation.isPending || productMutation.isPending}
          >
            {t('Generate')}
          </button>
          {step ? <span className="badge">{t('Writing {block}…', { block: t(step) })}</span> : null}
        </div>
        {jobId ? (
          <AiLivePreview
            key={jobId}
            shop={store.slug}
            token={token}
            jobId={jobId}
            currency={store.currency}
            onUse={(job) =>
              (!hasHome || confirm(t('Put this result into the home page draft? The live page stays until you publish.'))) && importMutation.mutate(job).catch(() => undefined)
            }
            onUseNew={useAsNew}
          />
        ) : null}
        {jobs.data.length ? (
          <ul className="muted">
            {jobs.data.slice(0, 5).map((j) => (
              <li key={j.id}>
                {j.brief.slice(0, 70)} —{' '}
                {j.status === 'SUCCEEDED' ? (<>
                  <button
                    type="button"
                    disabled={importMutation.isPending}
                    onClick={() =>
                      (!hasHome || confirm(t('Put this result into the home page draft? The live page stays until you publish.'))) &&
                      importMutation.mutate(j).catch(() => undefined)
                    }
                  >
                    {t('Use as home page')}
                  </button>
                  <button type="button" className="secondary" disabled={importMutation.isPending} onClick={() => useAsNew(j)}>
                    {t('Use as new page')}
                  </button></>
                ) : j.status === 'FAILED' ? (
                  <span className="badge critical">{t('Failed: {error}', { error: apiError(j.error ?? '') })}</span>
                ) : (
                  <span className="badge">{j.id === jobId || running ? t('Generating…') : t(`${j.status}|job`)}</span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </form>
      <div className="panel flush">
        {query.error ? <div className="notice">{query.error}</div> : null}
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('Title')}</th>
              <th>{t('URL')}</th>
              <th>{t('Status')}</th>
              <th>{t('Updated')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {query.data.map((p) => (
              <tr key={p.id}>
                <td>
                  <a href={`#/pages/${p.id}`}>
                    <strong>{p.title}</strong>
                  </a>
                </td>
                <td className="muted">
                  {p.slug === 'home' ? '/'
                    : p.slug === TEMPLATE_SLUGS.product ? t('Template: every product page')
                    : p.slug === TEMPLATE_SLUGS.collection ? t('Template: every collection page')
                    : p.slug === LAYOUT_SLUGS.header ? t('Header of every page')
                    : p.slug === LAYOUT_SLUGS.footer ? t('Footer of every page')
                    : `#/pages/${p.slug}`}
                </td>
                <td>
                  {p.publishedVersion ? (
                    <span className="badge success">{t('Published v{version}', { version: p.publishedVersion.version })}</span>
                  ) : (
                    <span className="badge">{t('Draft')}</span>
                  )}
                </td>
                <td className="muted">{formatDate(p.updatedAt)}</td>
                <td className="row-actions">
                  <a className="btn" href={`#/pages/${p.id}`}>
                    {t('Edit')}
                  </a>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => confirm(t('Delete "{title}"?', { title: p.title })) && deleteMutation.mutate(p.id).catch(() => undefined)}
                  >
                    {t('Delete')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {query.data.length === 0 && query.isLoading ? <div className="empty">{t('Loading...')}</div> : null}
        {query.data.length === 0 && !query.isLoading ? (
          <div className="empty">{t('No pages yet. Customize your home page or add a page like "About us".')}</div>
        ) : null}
      </div>
    </section>
  )
}

const styleLabel = (s: string) => s[0].toUpperCase() + s.slice(1)

// "Style" cards for AI pages; ids and colours match backend design.ts AI_LOOKS / PAGE_LOOKS (the backend applies them)
const AI_LOOKS = [
  { id: '', label: 'AI picks', hint: 'From your description and industry', bg: 'linear-gradient(135deg, #faf5ec 50%, #14110d 50%)', brand: '#9f546c', text: '#8c3b2e', font: 'Lora, serif' },
  { id: 'rustic', label: 'Warm, rustic', hint: 'Cream and brown. Coffee, tea, bakery, handmade', bg: '#faf5ec', brand: '#8c3b2e', text: '#2e241b', font: 'Playfair Display, serif' },
  { id: 'luxury', label: 'Luxury', hint: 'Dark with gold. Jewelry, premium gifts', bg: '#14110d', brand: '#c9a24a', text: '#f3ead8', font: 'Playfair Display, serif' },
  { id: 'soft', label: 'Soft, feminine', hint: 'Blush pink. Flowers, cosmetics, spa', bg: '#fff5f5', brand: '#9f546c', text: '#33252b', font: 'Playfair Display, serif' },
  { id: 'minimal', label: 'Minimal, modern', hint: 'Airy, cool blue. Tech, furniture', bg: '#f2f7fa', brand: '#21617c', text: '#1c2b33', font: 'Lexend, sans-serif' },
  { id: 'playful', label: 'Young, playful', hint: 'Bright orange, rounded. Toys, kids, snacks', bg: '#fff8ed', brand: '#d85e41', text: '#31241f', font: 'Quicksand, sans-serif' },
  { id: 'bold', label: 'Bold, strong', hint: 'Black and red, heavy type. Sport, streetwear', bg: '#171717', brand: '#ef5b48', text: '#f8f4ef', font: 'Montserrat, sans-serif' },
  { id: 'editorial', label: 'Magazine', hint: 'Black and white, big titles. Fashion, books', bg: '#ffffff', brand: '#333333', text: '#222222', font: 'Be Vietnam Pro, sans-serif' },
]

// Design style picker (sections.tsx DESIGN_STYLES); "auto" lets the AI pick one from the brief. Changeable later in Page settings.
function StyleSelect({ value, onChange, empty }: { value: string; onChange: (v: string) => void; empty: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t('Design style')} title={t('Design style')}>
      <option value="">{empty}</option>
      {DESIGN_STYLES.map((s) => (
        <option key={s} value={s}>
          {t('Design style')}: {t(styleLabel(s))}
        </option>
      ))}
    </select>
  )
}
