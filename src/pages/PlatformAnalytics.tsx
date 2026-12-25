import { useState } from 'react'
import { apiRequest, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import { formatDate } from '../lib/format'

type Day = { date: string; stores: number; merchants: number; publishes: number; aiOk: number; aiFailed: number }
type Count = { key: string; count: number }
type StoreRow = { name: string; slug: string; status: string; owner: string | null; ownerEmail: string | null; pages: number; published: number; aiJobs: number; lastActivity: string; active: boolean }
type Analytics = {
  days: number
  overview: {
    stores: { total: number; active: number; suspended: number; live: number; customDomain: number }
    merchants: { total: number; withStore: number; noStore: number; multiStore: number }
  }
  storeRows: StoreRow[]
  series: Day[]
  pages: { total: number; published: number }
  ai: { total: number; succeeded: number; failed: number; pageJobs: number; medianPageSeconds: number | null; kinds: Count[]; errors: Count[] }
  topStores: Array<{ name: string; slug: string; count: number }>
}

const OK = '#2e9e5b'
const FAIL = '#d1453b'
const BLUE = '#005bd3'
const LIGHT = '#8ab4f8'
const RANGES = [7, 30, 90]

// job.section -> what the merchant asked for
const KIND: Record<string, string> = { page: 'Whole page', ProductDescription: 'Product description', PageEdit: 'Page assistant' }

// Platform analytics: daily activity and AI health, drawn as plain SVG (no chart library for a handful of bars)
export function PlatformAnalytics({ token }: { token: string }) {
  const [days, setDays] = useState(30)
  const q = useQuery<Analytics | null>(['platform-analytics', token, days], () => apiRequest(`/platform/analytics?days=${days}`, { token }), { initialData: null })
  const a = q.data
  if (!a) return <div className="empty">{q.error ? t(q.error) : t('Loading...')}</div>
  const rate = a.ai.succeeded + a.ai.failed ? Math.round((100 * a.ai.succeeded) / (a.ai.succeeded + a.ai.failed)) : null
  return (
    <div className="analytics">
      <div className="segmented">
        {RANGES.map((n) => (
          <button key={n} type="button" className={days === n ? 'selected' : ''} onClick={() => setDays(n)}>
            {t('Last {days} days', { days: n })}
          </button>
        ))}
      </div>
      <div className="analytics-grid two">
        <Breakdown
          title={t('Stores')}
          total={a.overview.stores.total}
          rows={[
            [t('Active in the last {days} days', { days: a.days }), a.overview.stores.active, OK],
            [t('Live (has a published page)'), a.overview.stores.live, BLUE],
            [t('Custom domain'), a.overview.stores.customDomain, LIGHT],
            [t('Suspended'), a.overview.stores.suspended, FAIL],
          ]}
        />
        <Breakdown
          title={t('Merchants')}
          total={a.overview.merchants.total}
          rows={[
            [t('Own a store'), a.overview.merchants.withStore, OK],
            [t('More than one store'), a.overview.merchants.multiStore, BLUE],
            [t('No store yet'), a.overview.merchants.noStore, FAIL],
          ]}
        />
      </div>
      <StoreTable rows={a.storeRows} days={a.days} />
      <div className="stats-grid">
        {[
          [t('AI jobs'), a.ai.total, t('{count} whole pages', { count: a.ai.pageJobs })],
          [t('AI success rate'), rate === null ? '–' : `${rate}%`, t('{count} failed', { count: a.ai.failed })],
          [t('Median AI page time'), a.ai.medianPageSeconds === null ? '–' : `${a.ai.medianPageSeconds} s`, t('from request to result')],
          [t('Published pages'), a.pages.published, t('{published} of {total} pages', { published: a.pages.published, total: a.pages.total })],
        ].map(([label, value, hint]) => (
          <div className="panel stat-card" key={String(label)}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>
      <div className="analytics-grid">
        <Chart
          title={t('AI jobs per day')}
          days={a.series}
          series={[
            [t('Succeeded'), OK, (d) => d.aiOk],
            [t('Failed'), FAIL, (d) => d.aiFailed],
          ]}
        />
        <Chart title={t('Page publishes per day')} days={a.series} series={[[t('Publishes'), BLUE, (d) => d.publishes]]} />
        <Chart
          title={t('New stores and merchants per day')}
          days={a.series}
          series={[
            [t('New stores'), BLUE, (d) => d.stores],
            [t('New merchants'), LIGHT, (d) => d.merchants],
          ]}
        />
        <Ranked title={t('AI job types')} rows={a.ai.kinds.map((k) => [t(KIND[k.key] ?? k.key), k.count])} color={BLUE} />
        <Ranked title={t('Top stores by AI use')} rows={a.topStores.map((s) => [s.name, s.count])} color={LIGHT} />
        <Ranked title={t('Common AI errors')} rows={a.ai.errors.map((e) => [t(e.key), e.count])} color={FAIL} />
      </div>
    </div>
  )
}

// stacked daily bars; each bar has a <title> so hovering shows the exact numbers
function Chart({ title, days, series }: { title: string; days: Day[]; series: Array<[string, string, (d: Day) => number]> }) {
  const W = 320
  const H = 120
  const total = (d: Day) => series.reduce((sum, [, , get]) => sum + get(d), 0)
  const max = Math.max(1, ...days.map(total))
  const slot = W / days.length
  const bar = Math.max(1, slot * 0.7)
  const sum = days.reduce((s, d) => s + total(d), 0)
  return (
    <div className="panel chart-card">
      <div className="chart-head">
        <h3>{title}</h3>
        <span className="muted">{t('Total')}: {sum}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={title}>
        <line x1="0" x2={W} y1={H} y2={H} stroke="var(--border)" />
        <text x="0" y="10" className="chart-axis">{max}</text>
        {days.map((d, i) => {
          let y = H
          return (
            <g key={d.date}>
              <title>{`${d.date}: ${series.map(([label, , get]) => `${label} ${get(d)}`).join(', ')}`}</title>
              <rect x={i * slot} y="0" width={slot} height={H} fill="transparent" />
              {series.map(([label, color, get]) => {
                const h = (get(d) / max) * (H - 14)
                y -= h
                return h > 0 ? <rect key={label} x={i * slot + (slot - bar) / 2} y={y} width={bar} height={h} fill={color} rx="2" /> : null
              })}
            </g>
          )
        })}
        <text x="0" y={H + 15} className="chart-axis">{days[0]?.date.slice(5)}</text>
        <text x={W} y={H + 15} textAnchor="end" className="chart-axis">{days[days.length - 1]?.date.slice(5)}</text>
      </svg>
      <div className="chart-legend">
        {series.map(([label, color]) => (
          <span key={label}>
            <i style={{ background: color }} /> {label}
          </span>
        ))}
      </div>
    </div>
  )
}

function Ranked({ title, rows, color }: { title: string; rows: Array<[string, number]>; color: string }) {
  const max = Math.max(1, ...rows.map(([, n]) => n))
  return (
    <div className="panel chart-card">
      <h3>{title}</h3>
      {rows.length ? (
        <ul className="ranked">
          {rows.map(([label, n]) => (
            <li key={label}>
              <span title={label}>{label}</span>
              <div>
                <i style={{ width: `${(100 * n) / max}%`, background: color }} />
              </div>
              <b>{n}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t('No data yet.')}</p>
      )}
    </div>
  )
}

// "x of total" bars: share of stores / merchants in each state
function Breakdown({ title, total, rows }: { title: string; total: number; rows: Array<[string, number, string]> }) {
  return (
    <div className="panel chart-card">
      <div className="chart-head">
        <h3>{title}</h3>
        <strong className="breakdown-total">{total}</strong>
      </div>
      <ul className="ranked">
        {rows.map(([label, n, color]) => (
          <li key={label}>
            <span title={label}>{label}</span>
            <div>
              <i style={{ width: `${total ? (100 * n) / total : 0}%`, background: color }} />
            </div>
            <b>
              {n}
              <small className="muted"> ({total ? Math.round((100 * n) / total) : 0}%)</small>
            </b>
          </li>
        ))}
      </ul>
    </div>
  )
}

// one line per store, most recently active first
function StoreTable({ rows, days }: { rows: StoreRow[]; days: number }) {
  return (
    <div className="panel flush">
      <div className="chart-head table-head">
        <h3>{t('Store health')}</h3>
        <span className="muted">{t('AI jobs counted over the last {days} days', { days })}</span>
      </div>
      <table className="data-table">
        <thead>
          <tr>
            <th>{t('Store')}</th>
            <th>{t('Owner')}</th>
            <th>{t('Published pages')}</th>
            <th>{t('AI jobs')}</th>
            <th>{t('Last activity')}</th>
            <th>{t('Status')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.slug}>
              <td>
                <strong>{r.name}</strong>
                <div className="muted">{r.slug}</div>
              </td>
              <td>
                {r.owner ?? '–'}
                <div className="muted">{r.ownerEmail}</div>
              </td>
              <td>
                {r.published} / {r.pages}
              </td>
              <td>{r.aiJobs}</td>
              <td className="muted">{formatDate(r.lastActivity)}</td>
              <td>
                {r.status === 'SUSPENDED' ? (
                  <span className="badge critical">{t('Suspended')}</span>
                ) : r.published === 0 ? (
                  <span className="badge">{t('Not live')}</span>
                ) : r.active ? (
                  <span className="badge success">{t('Active|store')}</span>
                ) : (
                  <span className="badge">{t('Idle')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <div className="empty">{t('No data yet.')}</div> : null}
    </div>
  )
}
