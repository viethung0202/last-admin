import { useEffect, useState } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate } from '../lib/format'
import type { AiJob, PageProps, PageSummary, TemplateSummary } from '../lib/types'
import { starterHome } from '../builder/sections'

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
      notify('Page deleted')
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
  const importMutation = useMutation<AiJob, PageSummary>(
    async (job) => {
      const full = await apiRequest<AiJob>(`/stores/${store.slug}/ai/pages/${job.id}`, { token })
      // No home page yet: the result becomes the home page (what the storefront shows at /).
      const page = hasHome ? { title: `AI: ${job.brief.slice(0, 40)}` } : { title: 'Home', slug: 'home' }
      return apiRequest(base, { method: 'POST', token, body: JSON.stringify({ ...page, data: full.result }) })
    },
    { onSuccess: (page) => void (location.hash = `#/pages/${page.id}`), onError: notify },
  )
  const running = jobs.data.some((j) => j.status === 'PENDING' || j.status === 'RUNNING')
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => void jobs.refetch(), 2000)
    return () => clearInterval(timer)
  }, [running])

  const hasHome = query.data.some((p) => p.slug === 'home')

  return (
    <section className="page">
      <div className="page-header">
        <h2>Pages</h2>
        {!hasHome && !query.isLoading ? (
          <button
            type="button"
            disabled={createMutation.isPending}
            onClick={() => createMutation.mutate({ title: 'Home', slug: 'home', data: starterHome() }).catch(() => undefined)}
          >
            Customize home page
          </button>
        ) : null}
      </div>
      <form
        className="panel inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          createMutation.mutate({ title, templateId: templateId || undefined }).catch(() => undefined)
        }}
      >
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New page title, e.g. About us" aria-label="New page title" />
        {templates.data.length ? (
          <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} aria-label="Start from template">
            <option value="">Blank page</option>
            {templates.data.map((t) => (
              <option key={t.id} value={t.id}>
                Template: {t.name}
                {t.category ? ` (${t.category})` : ''}
              </option>
            ))}
          </select>
        ) : null}
        <button type="submit" disabled={!title.trim() || createMutation.isPending}>
          Add page
        </button>
      </form>
      <form
        className="panel form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          generateMutation.mutate(brief).then(() => setBrief(''), () => undefined)
        }}
      >
        <h3>Generate a page with AI</h3>
        <label>
          Describe your store and the page you want
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            rows={3}
            placeholder="e.g. Home page for a coffee shop, warm tone, a banner for 10% off, and a grid of our best sellers"
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={brief.trim().length < 10 || generateMutation.isPending}>
            Generate
          </button>
        </div>
        {jobs.data.length ? (
          <ul className="muted">
            {jobs.data.slice(0, 5).map((j) => (
              <li key={j.id}>
                {j.brief.slice(0, 70)} —{' '}
                {j.status === 'SUCCEEDED' ? (
                  <button type="button" disabled={importMutation.isPending} onClick={() => importMutation.mutate(j).catch(() => undefined)}>
                    {hasHome ? 'Create page from result' : 'Use as home page'}
                  </button>
                ) : j.status === 'FAILED' ? (
                  <span className="badge critical">Failed: {j.error}</span>
                ) : (
                  <span className="badge">{j.id === jobId || running ? 'Generating…' : j.status}</span>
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
              <th>Title</th>
              <th>URL</th>
              <th>Status</th>
              <th>Updated</th>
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
                <td className="muted">{p.slug === 'home' ? '/' : `#/pages/${p.slug}`}</td>
                <td>
                  {p.publishedVersion ? (
                    <span className="badge success">Published v{p.publishedVersion.version}</span>
                  ) : (
                    <span className="badge">Draft</span>
                  )}
                </td>
                <td className="muted">{formatDate(p.updatedAt)}</td>
                <td className="row-actions">
                  <a className="btn" href={`#/pages/${p.id}`}>
                    Edit
                  </a>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => confirm(`Delete "${p.title}"?`) && deleteMutation.mutate(p.id).catch(() => undefined)}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {query.data.length === 0 && !query.isLoading ? (
          <div className="empty">No pages yet. Customize your home page or add a page like "About us".</div>
        ) : null}
      </div>
    </section>
  )
}
