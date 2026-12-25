import { useState } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate } from '../lib/format'
import type { PlatformMerchant } from '../lib/types'
import { t } from '../lib/i18n'

type MerchantStore = {
  id: string
  slug: string
  name: string
  status: string
  role: string
  hostnames: string[]
  pages: number
  published: number
  aiJobs: number
  aiJobs30: number
  aiFailed30: number
  lastActivity: string
}
type MerchantDetail = Omit<PlatformMerchant, 'stores'> & { stores: MerchantStore[] }
type Change = { id: string; disabled?: boolean; storeStatus?: 'ACTIVE' | 'SUSPENDED' }

// Platform admin → merchants: search, open one to see their stores, lock the account or suspend every store they own.
export function PlatformMerchants({ token, notify, onChange }: { token: string; notify: (message: string) => void; onChange: () => void }) {
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const list = useQuery<PlatformMerchant[]>(['platform-merchants', search], () => apiRequest(`/platform/merchants?q=${encodeURIComponent(search)}`, { token }), {
    initialData: [],
  })
  const detail = useQuery<MerchantDetail | null>(
    ['platform-merchant', openId],
    () => (openId ? apiRequest(`/platform/merchants/${openId}`, { token }) : Promise.resolve(null)),
    { initialData: null },
  )
  const change = useMutation<Change, { stores: number }>(
    ({ id, ...body }) => apiRequest(`/platform/merchants/${id}`, { method: 'PATCH', token, body: JSON.stringify(body) }),
    {
      onSuccess: async (res, input) => {
        if (input.disabled !== undefined) notify(input.disabled ? t('Account locked') : t('Account unlocked'))
        if (input.storeStatus) notify(t(input.storeStatus === 'SUSPENDED' ? '{count} stores suspended' : '{count} stores reactivated', { count: res.stores }))
        await Promise.all([list.refetch(), detail.refetch()])
        onChange()
      },
      onError: notify,
    },
  )
  const m = openId && detail.data?.id === openId ? detail.data : null
  const owned = m ? m.stores.filter((s) => s.role === 'OWNER') : []

  return (
    <>
      <form
        className="panel inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          setSearch(q.trim())
        }}
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search by name or email')} aria-label={t('Search merchants')} />
        <button type="submit" className="secondary">
          {t('Search')}
        </button>
      </form>

      {m ? (
        <div className="panel merchant-detail">
          <div className="chart-head">
            <div>
              <h3>
                {m.name} {m.disabledAt ? <span className="badge critical">{t('Locked')}</span> : null}
                {m.platformAdmin ? <span className="badge">{t('Platform admin')}</span> : null}
              </h3>
              <div className="muted">
                {m.email} · {t('Joined')} {formatDate(m.createdAt)}
                {m.disabledAt ? ` · ${t('Locked')} ${formatDate(m.disabledAt)}` : ''}
              </div>
            </div>
            <button type="button" className="secondary" onClick={() => setOpenId(null)}>
              {t('Close')}
            </button>
          </div>
          <div className="row-actions">
            {m.disabledAt ? (
              <button type="button" className="secondary" disabled={change.isPending} onClick={() => change.mutate({ id: m.id, disabled: false }).catch(() => undefined)}>
                {t('Unlock account')}
              </button>
            ) : (
              <button
                type="button"
                className="danger"
                disabled={change.isPending || m.platformAdmin}
                title={m.platformAdmin ? t('A platform admin account cannot be locked') : undefined}
                onClick={() =>
                  confirm(t('Lock {name}? They are signed out everywhere and cannot sign in until unlocked.', { name: m.name })) &&
                  change.mutate({ id: m.id, disabled: true }).catch(() => undefined)
                }
              >
                {t('Lock account')}
              </button>
            )}
            {owned.length ? (
              <>
                <button
                  type="button"
                  className="danger"
                  disabled={change.isPending || owned.every((s) => s.status === 'SUSPENDED')}
                  onClick={() =>
                    confirm(t('Suspend all {count} stores owned by {name}? Shoppers will see them as closed.', { count: owned.length, name: m.name })) &&
                    change.mutate({ id: m.id, storeStatus: 'SUSPENDED' }).catch(() => undefined)
                  }
                >
                  {t('Suspend all stores')}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={change.isPending || owned.every((s) => s.status === 'ACTIVE')}
                  onClick={() => change.mutate({ id: m.id, storeStatus: 'ACTIVE' }).catch(() => undefined)}
                >
                  {t('Reactivate all stores')}
                </button>
              </>
            ) : null}
          </div>
          {m.stores.length ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('Store')}</th>
                  <th>{t('Role')}</th>
                  <th>{t('Published pages')}</th>
                  <th>{t('AI jobs (30 days)')}</th>
                  <th>{t('Last activity')}</th>
                  <th>{t('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {m.stores.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.name}</strong>
                      <div className="muted">{s.hostnames[0] ?? s.slug}</div>
                    </td>
                    <td>{s.role === 'OWNER' ? t('owner') : t('staff')}</td>
                    <td>
                      {s.published} / {s.pages}
                    </td>
                    <td>
                      {s.aiJobs30}
                      {s.aiFailed30 ? <span className="muted"> ({t('{count} failed', { count: s.aiFailed30 })})</span> : null}
                      <div className="muted">{t('{count} in total', { count: s.aiJobs })}</div>
                    </td>
                    <td className="muted">{formatDate(s.lastActivity)}</td>
                    <td>
                      <span className={s.status === 'ACTIVE' ? 'badge success' : 'badge critical'}>{s.status === 'ACTIVE' ? t('Active|store') : t('Suspended')}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">{t('This merchant has not created a store yet.')}</p>
          )}
        </div>
      ) : null}

      <div className="panel flush">
        {list.error ? <div className="notice">{list.error}</div> : null}
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('Merchant')}</th>
              <th>{t('Stores')}</th>
              <th>{t('Joined')}</th>
              <th>{t('Status')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.data.map((row) => (
              <tr key={row.id} className={row.id === openId ? 'selected' : ''}>
                <td>
                  <strong>{row.name}</strong>
                  <div className="muted">{row.email}</div>
                </td>
                <td className="muted">
                  {row.stores.length
                    ? row.stores.map((s) => `${s.name} (${s.role === 'OWNER' ? t('owner') : t('staff')}${s.status === 'SUSPENDED' ? `, ${t('suspended')}` : ''})`).join(', ')
                    : '—'}
                </td>
                <td className="muted">{formatDate(row.createdAt)}</td>
                <td>
                  {row.disabledAt ? (
                    <span className="badge critical">{t('Locked')}</span>
                  ) : row.platformAdmin ? (
                    <span className="badge">{t('Platform admin')}</span>
                  ) : (
                    <span className="badge success">{t('Active|store')}</span>
                  )}
                </td>
                <td className="row-actions">
                  <button type="button" className="secondary" onClick={() => setOpenId(row.id)}>
                    {t('Details')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.data.length === 0 && !list.isLoading ? <div className="empty">{t('No merchants found.')}</div> : null}
      </div>
    </>
  )
}
