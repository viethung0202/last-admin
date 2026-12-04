import { useState } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import type { AppBlockDef } from '../builder/sections'

type PlatformApp = { id: string; handle: string; name: string; developer: string; description: string; blocks: AppBlockDef[]; published: boolean; _count: { installs: number } }
const EXAMPLE = JSON.stringify(
  [{ handle: 'reviews', name: 'Product reviews', url: 'https://apps.example.com/reviews', height: 300, fields: [{ key: 'title', label: 'Title', type: 'text', default: 'Reviews' }] }],
  null,
  2,
)
const EMPTY = { id: '', handle: '', name: '', developer: '', description: '', blocks: EXAMPLE }

// Platform admin registers third-party apps and the blocks each one declares (validated by the API).
export function PlatformApps({ token, notify }: { token: string; notify: (message: string) => void }) {
  const query = useQuery<PlatformApp[]>(['platform-apps'], () => apiRequest('/platform/apps', { token }), { initialData: [] })
  const [form, setForm] = useState(EMPTY)
  const save = useMutation<typeof form, unknown>(
    ({ id, blocks, ...rest }) => {
      let parsed: unknown
      try {
        parsed = JSON.parse(blocks)
      } catch {
        throw new Error(t('Blocks must be valid JSON'))
      }
      const body = JSON.stringify({ ...rest, blocks: parsed })
      return id ? apiRequest(`/platform/apps/${id}`, { method: 'PUT', token, body }) : apiRequest('/platform/apps', { method: 'POST', token, body })
    },
    {
      onSuccess: async () => {
        notify(t('App saved'))
        setForm(EMPTY)
        await query.refetch()
      },
      onError: notify,
    },
  )
  const patch = useMutation<{ id: string; published?: boolean; remove?: boolean }, unknown>(
    ({ id, published, remove }) =>
      remove ? apiRequest(`/platform/apps/${id}`, { method: 'DELETE', token }) : apiRequest(`/platform/apps/${id}`, { method: 'PUT', token, body: JSON.stringify({ published }) }),
    { onSuccess: () => query.refetch(), onError: notify },
  )
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })

  return (
    <>
      <form
        className="panel form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(form).catch(() => undefined)
        }}
      >
        <h3>{form.id ? t('Edit app') : t('Register an app')}</h3>
        <div className="two-col">
          <label>
            {t('Name')}
            <input value={form.name} onChange={set('name')} />
          </label>
          <label>
            {t('Handle')}
            <input value={form.handle} onChange={set('handle')} placeholder="reviews" />
          </label>
          <label>
            {t('Developer')}
            <input value={form.developer} onChange={set('developer')} />
          </label>
          <label>
            {t('Description')}
            <input value={form.description} onChange={set('description')} />
          </label>
        </div>
        <label>
          {t('Blocks (JSON): handle, name, url, height, fields [key, label, type text|number|select, options, default]')}
          <textarea className="mono" rows={10} value={form.blocks} onChange={set('blocks')} />
        </label>
        <div className="actions">
          <button type="submit" disabled={save.isPending || !form.name.trim()}>
            {form.id ? t('Save') : t('Register')}
          </button>
          {form.id ? (
            <button type="button" className="secondary" onClick={() => setForm(EMPTY)}>
              {t('Cancel')}
            </button>
          ) : null}
        </div>
      </form>
      <div className="panel flush">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('App')}</th>
              <th>{t('Blocks|app')}</th>
              <th>{t('Installs')}</th>
              <th>{t('Status')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {query.data.map((app) => (
              <tr key={app.id}>
                <td>
                  <strong>{app.name}</strong>
                  <div className="muted">
                    {app.handle} · {app.developer}
                  </div>
                </td>
                <td>{app.blocks.map((b) => b.name).join(', ')}</td>
                <td>{app._count.installs}</td>
                <td>{app.published ? <span className="badge success">{t('Published')}</span> : <span className="badge">{t('Hidden')}</span>}</td>
                <td className="row-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setForm({ id: app.id, handle: app.handle, name: app.name, developer: app.developer, description: app.description, blocks: JSON.stringify(app.blocks, null, 2) })
                    }
                  >
                    {t('Edit')}
                  </button>
                  <button type="button" className="secondary" onClick={() => patch.mutate({ id: app.id, published: !app.published }).catch(() => undefined)}>
                    {app.published ? t('Hide') : t('Publish')}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => confirm(t('Delete "{title}"?', { title: app.name })) && patch.mutate({ id: app.id, remove: true }).catch(() => undefined)}
                  >
                    {t('Delete')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {query.data.length === 0 && !query.isLoading ? <div className="empty">{t('No apps registered yet.')}</div> : null}
      </div>
    </>
  )
}
