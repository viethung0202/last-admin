import { useState } from 'react'
import { apiRequest, useQuery } from '../lib/api'
import { formatDate, formatMoney } from '../lib/format'
import { t } from '../lib/i18n'
import type { Order, PageProps } from '../lib/types'

type Summary = {
  products: number
  activeProducts: number
  orders: number
  pendingOrders: number
  toFulfill: number
  customers: number
  revenue: string
  lowStock: Array<{ id: string; stock: number; product: { id: string; name: string } }>
  recentOrders: Order[]
  days: number
  series: Array<{ date: string; sales: number; orders: number }>
}

const RANGES = [
  { days: 7, label: t('Last 7 days') },
  { days: 30, label: t('Last 30 days') },
  { days: 90, label: t('Last 90 days') },
]

export function DashboardPage({ store, token }: PageProps) {
  const [days, setDays] = useState(30)
  const summaryQuery = useQuery<Summary | null>(
    ['dashboard', store.slug, days],
    () => apiRequest(`/stores/${store.slug}/dashboard?days=${days}`, { token }),
    { initialData: null },
  )
  const data = summaryQuery.data

  if (!data) {
    return (
      <section className="panel">
        <div className={summaryQuery.error ? 'notice' : 'empty'}>{summaryQuery.error || t('Loading...')}</div>
      </section>
    )
  }

  const sales = data.series.reduce((sum, day) => sum + day.sales, 0)
  const orders = data.series.reduce((sum, day) => sum + day.orders, 0)
  const stats = [
    { label: t('Total sales'), value: formatMoney(sales, store.currency) },
    { label: t('Orders'), value: orders },
    { label: t('Average order value'), value: formatMoney(orders ? Math.round(sales / orders) : 0, store.currency) },
    { label: t('Customers'), value: data.customers, hint: t('all time') },
  ]
  const todo = [
    { count: data.toFulfill, shown: data.toFulfill, text: data.toFulfill === 1 ? t('paid order to fulfill') : t('paid orders to fulfill'), href: '#/orders' },
    { count: data.pendingOrders, shown: data.pendingOrders, text: data.pendingOrders === 1 ? t('order waiting for payment') : t('orders waiting for payment'), href: '#/orders' },
    // the API returns at most 5 low-stock variants
    { count: data.lowStock.length, shown: data.lowStock.length >= 5 ? '5+' : data.lowStock.length, text: t('variants low on stock'), href: '#/products' },
  ].filter((item) => item.count > 0)

  return (
    <section className="dashboard">
      <div className="dashboard-head">
        <h2>{t('Home')}</h2>
        <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
          {RANGES.map((range) => (
            <option key={range.days} value={range.days}>
              {range.label}
            </option>
          ))}
        </select>
        {summaryQuery.isLoading ? <small className="muted">{t('Updating...')}</small> : null}
      </div>

      <div className="panel">
        <div className="stats-grid">
          {stats.map((stat) => (
            <div className="stat-card" key={stat.label}>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
              {stat.hint ? <small>{stat.hint}</small> : null}
            </div>
          ))}
        </div>
        <SalesChart series={data.series} currency={store.currency} />
      </div>

      <section className="panel">
        <h2>{t('Things to do')}</h2>
        <div className="table">
          {todo.map((item) => (
            <a className="list-row todo-row" href={item.href} key={item.text}>
              <strong>
                {item.shown} {item.text}
              </strong>
              <span>›</span>
            </a>
          ))}
          {todo.length === 0 ? <div className="empty">{t('All caught up: nothing needs your attention.')}</div> : null}
        </div>
      </section>

      <div className="content-grid">
        <section className="panel">
          <div className="section-heading">
            <h2>{t('Recent orders')}</h2>
            <a href="#/orders">{t('All orders')}</a>
          </div>
          <div className="table">
            {data.recentOrders.map((order) => (
              <div className="list-row" key={order.id}>
                <div>
                  <strong>{order.guestName ?? t('Guest')}</strong>
                  <span>{formatDate(order.createdAt)}</span>
                </div>
                <span>{formatMoney(order.total, store.currency)}</span>
                <span className="status">{t(order.status)}</span>
              </div>
            ))}
            {data.recentOrders.length === 0 ? <div className="empty">{t('No orders yet.')}</div> : null}
          </div>
        </section>
        <section className="panel">
          <h2>{t('Low stock')}</h2>
          <div className="table">
            {data.lowStock.map((variant) => (
              <div className="list-row" key={variant.id}>
                <strong>{variant.product.name}</strong>
                <span className={variant.stock === 0 ? 'status danger' : 'status'}>{t('{count} left', { count: variant.stock })}</span>
              </div>
            ))}
            {data.lowStock.length === 0 ? <div className="empty">{t('All active products have more than 5 in stock.')}</div> : null}
          </div>
        </section>
      </div>
    </section>
  )
}

// plain SVG line chart, no chart library; hover a day for its numbers
function SalesChart({ series, currency }: { series: Summary['series']; currency: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const width = 800
  const height = 180
  const max = Math.max(...series.map((day) => day.sales), 1)
  const x = (i: number) => (series.length > 1 ? (i / (series.length - 1)) * width : width / 2)
  const y = (value: number) => height - (value / max) * (height - 10)
  const line = series.map((day, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(day.sales).toFixed(1)}`).join(' ')
  const shown = hover === null ? null : series[hover]

  return (
    <div className="sales-chart">
      <div className="sales-chart-label">
        {shown
          ? `${shown.date}: ${formatMoney(shown.sales, currency)} · ${t(shown.orders === 1 ? '{count} order' : '{count} orders', { count: shown.orders })}`
          : t('Sales over time')}
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={t('Sales per day')}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          setHover(Math.round(((event.clientX - box.left) / box.width) * (series.length - 1)))
        }}
      >
        <path d={`${line} L${width},${height} L0,${height} Z`} className="sales-chart-area" />
        <path d={line} className="sales-chart-line" vectorEffect="non-scaling-stroke" />
        {hover !== null ? (
          <line x1={x(hover)} x2={x(hover)} y1={0} y2={height} className="sales-chart-cursor" vectorEffect="non-scaling-stroke" />
        ) : null}
      </svg>
      <div className="sales-chart-axis">
        <span>{series[0]?.date}</span>
        <span>{series[series.length - 1]?.date}</span>
      </div>
    </div>
  )
}
