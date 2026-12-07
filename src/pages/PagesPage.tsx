import { useEffect, useState } from 'react'
import { apiError, apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate } from '../lib/format'
import type { AiJob, PageDetail, PageProps, PageSummary, TemplateSummary } from '../lib/types'
import { LAYOUT_SLUGS, starterHome, starterLayout, starterTemplate, TEMPLATE_SLUGS } from '../builder/sections'
import { t } from '../lib/i18n'
import { AiLivePreview } from '../builder/AiLive'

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
  const templates = useQuery<TemplateSummary[]>(['templates'], () => apiRequest('/templates', { token }), { initialData: [] })
  const query = useQuery<PageSummary[]>(['pages', store.slug], () => apiRequest(base, { token }), { initialData: [] })

  const createMutation = useMutation<{ title: string; slug?: string; data?: unknown; templateId?: string }, PageSummary>(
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
  const jobs = useQuery<AiJob[]>(['ai-jobs', store.slug], () => apiRequest(`/stores/${store.slug}/ai/pages`, { token }), { initialData: [] })
  const generateMutation = useMutation<string, AiJob>(
    (text) => apiRequest(`/stores/${store.slug}/ai/pages`, { method: 'POST', token, body: JSON.stringify({ brief: text }) }),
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
  const importMutation = useMutation<AiJob, { id: string }>(
    async (job) => {
      const full = await apiRequest<AiJob>(`/stores/${store.slug}/ai/pages/${job.id}`, { token })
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
        className="panel inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          createMutation.mutate({ title, templateId: templateId || undefined }).catch(() => undefined)
        }}
      >
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('New page title, e.g. About us')} aria-label={t('New page title')} />
        {templates.data.length ? (
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} aria-label={t('Start from template')}>
            <option value="">{t('Blank page')}</option>
            {templates.data.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {t('Template: {name}', { name: tpl.name })}
                {tpl.category ? ` (${tpl.category})` : ''}
              </option>
            ))}
          </select>
        ) : null}
        <button type="submit" disabled={!title.trim() || createMutation.isPending}>
          {t('Add page')}
        </button>
      </form>
      <form
        className="panel form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          generateMutation.mutate(brief).then(() => setBrief(''), () => undefined)
        }}
      >
        <h3>{t('Generate your home page with AI')}</h3>
        <label>
          {t('Describe your store and the look you want')}
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            rows={3}
            placeholder={t('e.g. Home page for a coffee shop, warm tone, a banner for 10% off, and a grid of our best sellers')}
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={brief.trim().length < 10 || generateMutation.isPending}>
            {t('Generate')}
          </button>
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
          />
        ) : null}
        {jobs.data.length ? (
          <ul className="muted">
            {jobs.data.slice(0, 5).map((j) => (
              <li key={j.id}>
                {j.brief.slice(0, 70)} —{' '}
                {j.status === 'SUCCEEDED' ? (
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
