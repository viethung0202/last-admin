import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate } from '../lib/format'
import type { AiJob, PlatformMerchant, PlatformStats, PlatformStore, TemplateSummary, VnpaySettings } from '../lib/types'
import { starterHome } from '../builder/sections'
import { t } from '../lib/i18n'
import { PlatformApps } from './PlatformApps'

type Props = { token: string; notify: (message: string) => void; section?: string }

const SECTIONS = [
  ['stores', t('Stores')],
  ['merchants', t('Merchants')],
  ['templates', t('Templates')],
  ['apps', t('Apps')],
  ['payments', t('Payments')],
] as const

// Platform admin (operator of the SaaS): lock stores, see merchants, curate templates, shared VNPAY account.
export function PlatformPage({ token, notify, section = 'stores' }: Props) {
  const stats = useQuery<PlatformStats | null>(['platform-stats', token], () => apiRequest('/platform/stats', { token }), { initialData: null })
  const s = stats.data
  return (
    <section className="page">
      <div className="page-header">
        <h2>{t('Platform admin')}</h2>
      </div>
      {s ? (
        <div className="stats-grid">
          {[
            [t('Stores'), s.stores, s.suspended ? t('{count} suspended', { count: s.suspended }) : ''],
            [t('Merchants'), s.merchants, ''],
            [t('Orders'), s.orders, t('all stores')],
            [t('Templates'), s.templates, ''],
          ].map(([label, value, hint]) => (
            <div className="panel stat-card" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
              {hint ? <small>{hint}</small> : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="segmented">
        {SECTIONS.map(([key, label]) => (
          <button key={key} type="button" className={section === key ? 'selected' : ''} onClick={() => (location.hash = `#/platform/${key}`)}>
            {label}
          </button>
        ))}
      </div>
      {section === 'stores' ? <Stores token={token} notify={notify} onChange={stats.refetch} /> : null}
      {section === 'merchants' ? <Merchants token={token} /> : null}
      {section === 'templates' ? <Templates token={token} notify={notify} onChange={stats.refetch} /> : null}
      {section === 'apps' ? <PlatformApps token={token} notify={notify} /> : null}
      {section === 'payments' ? <Payments token={token} notify={notify} /> : null}
    </section>
  )
}

function Stores({ token, notify, onChange }: Omit<Props, 'section'> & { onChange: () => void }) {
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const query = useQuery<PlatformStore[]>(['platform-stores', search], () => apiRequest(`/platform/stores?q=${encodeURIComponent(search)}`, { token }), {
    initialData: [],
  })
  const statusMutation = useMutation<{ id: string; status: string }, unknown>(
    ({ id, status }) => apiRequest(`/platform/stores/${id}`, { method: 'PATCH', token, body: JSON.stringify({ status }) }),
    {
      onSuccess: async (_, { status }) => {
        notify(status === 'SUSPENDED' ? t('Store suspended') : t('Store activated'))
        await query.refetch()
        onChange()
      },
      onError: notify,
    },
  )
  return (
    <>
      <form
        className="panel inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          setSearch(q.trim())
        }}
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search by store name or slug')} aria-label={t('Search stores')} />
        <button type="submit" className="secondary">
          {t('Search')}
        </button>
      </form>
      <div className="panel flush">
        {query.error ? <div className="notice">{query.error}</div> : null}
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('Store')}</th>
              <th>{t('Owner')}</th>
              <th>{t('Products')}</th>
              <th>{t('Orders')}</th>
              <th>{t('Created')}</th>
              <th>{t('Status')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {query.data.map((store) => (
              <tr key={store.id}>
                <td>
                  <strong>{store.name}</strong>
                  <div className="muted">{store.slug}</div>
                </td>
                <td className="muted">{store.owners.map((o) => o.email).join(', ')}</td>
                <td>{store.productCount}</td>
                <td>{store.orderCount}</td>
                <td className="muted">{formatDate(store.createdAt)}</td>
                <td>
                  <span className={store.status === 'ACTIVE' ? 'badge success' : 'badge critical'}>{store.status === 'ACTIVE' ? t('Active|store') : t('Suspended')}</span>
                </td>
                <td className="row-actions">
                  {store.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      className="danger"
                      disabled={statusMutation.isPending}
                      onClick={() =>
                        confirm(t('Suspend "{name}"? Shoppers will see the store as closed.', { name: store.name })) &&
                        statusMutation.mutate({ id: store.id, status: 'SUSPENDED' }).catch(() => undefined)
                      }
                    >
                      {t('Suspend')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ id: store.id, status: 'ACTIVE' }).catch(() => undefined)}
                    >
                      {t('Activate')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {query.data.length === 0 && !query.isLoading ? <div className="empty">{t('No stores found.')}</div> : null}
      </div>
    </>
  )
}

function Merchants({ token }: { token: string }) {
  const query = useQuery<PlatformMerchant[]>(['platform-merchants'], () => apiRequest('/platform/merchants', { token }), { initialData: [] })
  return (
    <div className="panel flush">
      {query.error ? <div className="notice">{query.error}</div> : null}
      <table className="data-table">
        <thead>
          <tr>
            <th>{t('Merchant')}</th>
            <th>{t('Stores')}</th>
            <th>{t('Joined')}</th>
          </tr>
        </thead>
        <tbody>
          {query.data.map((m) => (
            <tr key={m.id}>
              <td>
                <strong>{m.name}</strong>
                <div className="muted">{m.email}</div>
              </td>
              <td className="muted">
                {m.stores.length ? m.stores.map((s) => `${s.name} (${s.role === 'OWNER' ? t('owner') : t('staff')}${s.status === 'SUSPENDED' ? `, ${t('suspended')}` : ''})`).join(', ') : '—'}
              </td>
              <td className="muted">{formatDate(m.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const EMPTY_TEMPLATE = { id: '', name: '', category: '', thumbnailUrl: '', description: '' }

function Templates({ token, notify, onChange }: Omit<Props, 'section'> & { onChange: () => void }) {
  const query = useQuery<TemplateSummary[]>(['platform-templates'], () => apiRequest('/platform/templates', { token }), { initialData: [] })
  const [form, setForm] = useState(EMPTY_TEMPLATE)
  const refresh = async () => {
    await query.refetch()
    onChange()
  }
  // AI: the job's result becomes an unpublished AI template; poll the job list until nothing is running.
  const [ai, setAi] = useState({ name: '', brief: '' })
  const jobs = useQuery<AiJob[]>(['platform-ai-jobs'], () => apiRequest('/platform/ai/templates', { token }), { initialData: [] })
  const running = jobs.data.some((j) => j.status === 'PENDING' || j.status === 'RUNNING')
  const wasRunning = useRef(false)
  useEffect(() => {
    if (running) wasRunning.current = true
    else if (wasRunning.current) {
      wasRunning.current = false
      void refresh()
    }
    if (!running) return
    const timer = setInterval(() => void jobs.refetch(), 2000)
    return () => clearInterval(timer)
  }, [running])
  const aiMutation = useMutation<typeof ai, unknown>(
    (input) => apiRequest('/platform/ai/templates', { method: 'POST', token, body: JSON.stringify(input) }),
    {
      onSuccess: async () => {
        setAi({ name: '', brief: '' })
        await jobs.refetch()
      },
      onError: notify,
    },
  )
  const saveMutation = useMutation<typeof form, TemplateSummary>(
    ({ id, ...input }) =>
      id
        ? apiRequest(`/platform/templates/${id}`, { method: 'PUT', token, body: JSON.stringify(input) })
        : apiRequest('/platform/templates', { method: 'POST', token, body: JSON.stringify({ ...input, data: starterHome() }) }),
    {
      onSuccess: async (created, input) => {
        setForm(EMPTY_TEMPLATE)
        if (input.id) {
          notify(t('Template updated'))
          await refresh()
        } else location.hash = `#/platform/templates/${created.id}`
      },
      onError: notify,
    },
  )
  const patchMutation = useMutation<{ id: string; published: boolean }, unknown>(
    ({ id, published }) => apiRequest(`/platform/templates/${id}`, { method: 'PUT', token, body: JSON.stringify({ published }) }),
    { onSuccess: refresh, onError: notify },
  )
  const deleteMutation = useMutation<string, unknown>((id) => apiRequest(`/platform/templates/${id}`, { method: 'DELETE', token }), {
    onSuccess: async () => {
      notify(t('Template deleted'))
      await refresh()
    },
    onError: notify,
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    saveMutation.mutate(form).catch(() => undefined)
  }

  return (
    <>
      <form className="panel form-grid" onSubmit={submit}>
        <h3>{form.id ? t('Edit template details') : t('New template')}</h3>
        <label>
          {t('Template name')}
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('e.g. Fashion boutique')} />
        </label>
        <label>
          {t('Category')}
          <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder={t('Fashion, Food, Electronics...')} />
        </label>
        <label>
          {t('Thumbnail URL')}
          <input value={form.thumbnailUrl} onChange={(e) => setForm({ ...form, thumbnailUrl: e.target.value })} placeholder="https://..." />
        </label>
        <label>
          {t('Description')}
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
        </label>
        <div className="actions">
          <button type="submit" disabled={!form.name.trim() || saveMutation.isPending}>
            {form.id ? t('Save details') : t('Create and design')}
          </button>
          {form.id ? (
            <button type="button" className="secondary" onClick={() => setForm(EMPTY_TEMPLATE)}>
              {t('Cancel')}
            </button>
          ) : null}
        </div>
      </form>
      <form
        className="panel form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          aiMutation.mutate(ai).catch(() => undefined)
        }}
      >
        <h3>{t('Generate a template with AI')}</h3>
        <label>
          {t('Template name')}
          <input value={ai.name} onChange={(e) => setAi({ ...ai, name: e.target.value })} placeholder={t('e.g. Coffee shop')} />
        </label>
        <label>
          {t('Brief')}
          <textarea value={ai.brief} onChange={(e) => setAi({ ...ai, brief: e.target.value })} rows={3} />
        </label>
        <div className="actions">
          <button type="submit" disabled={!ai.name.trim() || ai.brief.trim().length < 10 || aiMutation.isPending}>
            {t('Generate')}
          </button>
          {running ? <span className="badge">{t('Generating…')}</span> : null}
        </div>
        {jobs.data.filter((j) => j.status === 'FAILED').slice(0, 3).map((j) => (
          <div className="notice" key={j.id}>
            {t('Failed: {brief} — {error}', { brief: j.brief.slice(0, 50), error: j.error ?? '' })}
          </div>
        ))}
      </form>
      <div className="panel flush">
        {query.error ? <div className="notice">{query.error}</div> : null}
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('Template')}</th>
              <th>{t('Category')}</th>
              <th>{t('Source')}</th>
              <th>{t('Status')}</th>
              <th>{t('Updated')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {query.data.map((tpl) => (
              <tr key={tpl.id}>
                <td>
                  <div className="thumb-cell">
                    {tpl.thumbnailUrl ? <img src={tpl.thumbnailUrl} alt="" /> : null}
                    <a href={`#/platform/templates/${tpl.id}`}>
                      <strong>{tpl.name}</strong>
                    </a>
                  </div>
                </td>
                <td className="muted">{tpl.category ?? '—'}</td>
                <td className="muted">{tpl.source === 'AI' ? 'AI' : t('Platform')}</td>
                <td>{tpl.published ? <span className="badge success">{t('Published')}</span> : <span className="badge">{t('Hidden')}</span>}</td>
                <td className="muted">{tpl.updatedAt ? formatDate(tpl.updatedAt) : ''}</td>
                <td className="row-actions">
                  <a className="btn" href={`#/platform/templates/${tpl.id}`}>
                    {t('Design')}
                  </a>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setForm({ id: tpl.id, name: tpl.name, category: tpl.category ?? '', thumbnailUrl: tpl.thumbnailUrl ?? '', description: tpl.description ?? '' })
                    }
                  >
                    {t('Details')}
                  </button>
                  <button type="button" className="secondary" onClick={() => patchMutation.mutate({ id: tpl.id, published: !tpl.published }).catch(() => undefined)}>
                    {tpl.published ? t('Unpublish') : t('Publish')}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => confirm(t('Delete template "{name}"? Pages already made from it are kept.', { name: tpl.name })) && deleteMutation.mutate(tpl.id).catch(() => undefined)}
                  >
                    {t('Delete')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {query.data.length === 0 && !query.isLoading ? <div className="empty">{t('No templates yet. Merchants only see published templates.')}</div> : null}
      </div>
    </>
  )
}

function Payments({ token, notify }: Omit<Props, 'section'>) {
  const [form, setForm] = useState({ tmnCode: '', hashSecret: '', payUrl: '' })
  const query = useQuery<VnpaySettings | null>(
    ['platform-vnpay'],
    async () => {
      const data = await apiRequest<VnpaySettings>('/platform/settings/vnpay', { token })
      setForm({ tmnCode: data.tmnCode, hashSecret: '', payUrl: data.payUrl })
      return data
    },
    { initialData: null },
  )
  const saveMutation = useMutation<typeof form, VnpaySettings>(
    (input) => apiRequest('/platform/settings/vnpay', { method: 'PUT', token, body: JSON.stringify(input) }),
    {
      onSuccess: (data) => {
        query.setData(data)
        setForm({ tmnCode: data.tmnCode, hashSecret: '', payUrl: data.payUrl })
        notify(data.tmnCode ? t('VNPAY settings saved') : t('VNPAY settings cleared'))
      },
      onError: notify,
    },
  )
  const v = query.data
  // the form is filled when the settings load, so don't show it before (typing would be overwritten)
  if (query.error) return <div className="notice">{query.error}</div>
  if (!v) return <div className="empty">{t('Loading...')}</div>
  return (
    <form
      className="panel form-grid"
      onSubmit={(e) => {
        e.preventDefault()
        saveMutation.mutate(form).catch(() => undefined)
      }}
    >
      <h3>{t('VNPAY merchant account')}</h3>
      <p className="muted">
        {t('One VNPAY account is shared by all stores. Stores turn VNPAY on or off in their own settings.')}
        {v?.envFallback ? ` ${t('Currently using the server environment config.')}` : ''}
      </p>
      <label>
        {t('TMN code')}
        <input value={form.tmnCode} onChange={(e) => setForm({ ...form, tmnCode: e.target.value })} placeholder={t('Leave empty to use the server env config')} />
      </label>
      <label>
        {t('Hash secret')}
        <input
          type="password"
          autoComplete="off"
          value={form.hashSecret}
          onChange={(e) => setForm({ ...form, hashSecret: e.target.value })}
          placeholder={v?.hashSecretSet ? t('Saved. Leave empty to keep it') : t('Required')}
        />
      </label>
      <label>
        {t('Payment URL')}
        <input value={form.payUrl} onChange={(e) => setForm({ ...form, payUrl: e.target.value })} placeholder="https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html" />
      </label>
      <button type="submit" className="fit" disabled={saveMutation.isPending}>
        {t('Save')}
      </button>
    </form>
  )
}
