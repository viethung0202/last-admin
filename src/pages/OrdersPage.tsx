import { useState } from 'react'
import { t } from '../lib/i18n'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { ORDER_STATUSES, formatDate, formatMoney } from '../lib/format'
import type { Order, OrderStatus, PageProps } from '../lib/types'

export function OrdersPage({ store, token, notify }: PageProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL')
  const [openId, setOpenId] = useState<string | null>(null)
  const base = `/stores/${store.slug}/orders`

  const ordersQuery = useQuery<Order[]>(
    ['orders', store.slug],
    () => apiRequest(base, { token }),
    { initialData: [] },
  )

  const statusMutation = useMutation<{ orderId: string; status: OrderStatus }, Order>(
    (input) =>
      apiRequest(`${base}/${input.orderId}/status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status: input.status }),
      }),
    {
      onSuccess: async () => {
        notify(t('Order status updated'))
        await ordersQuery.refetch()
      },
      onError: notify,
    },
  )

  const shipMutation = useMutation<{ orderId: string; carrier: string; trackingCode: string }, Order>(
    ({ orderId, ...body }) => apiRequest(`${base}/${orderId}/shipment`, { method: 'PATCH', token, body: JSON.stringify(body) }),
    {
      onSuccess: async () => {
        notify(t('Shipment saved. The order is SHIPPED.'))
        await ordersQuery.refetch()
      },
      onError: notify,
    },
  )

  // GHN: book the parcel with the store's GHN account, or read its status back from GHN
  const ghnMutation = useMutation<{ orderId: string; action: 'create' | 'sync' }, Order>(
    ({ orderId, action }) => apiRequest(`${base}/${orderId}/ghn${action === 'sync' ? '/sync' : ''}`, { method: 'POST', token }),
    {
      onSuccess: async (order, { action }) => {
        notify(action === 'create' ? t('GHN shipment {code} created', { code: order.trackingCode ?? '' }) : t('GHN status: {status}', { status: order.shippingStatus ?? '' }))
        await ordersQuery.refetch()
      },
      onError: notify,
    },
  )

  // paid online: the money goes back through VNPAY, which also cancels the order
  const refundMutation = useMutation<string, Order>(
    (orderId) => apiRequest(`${base}/${orderId}/refund`, { method: 'POST', token }),
    {
      onSuccess: async () => {
        notify(t('Refunded through VNPAY. The order is cancelled and stock returned.'))
        await ordersQuery.refetch()
      },
      onError: notify,
    },
  )

  const orders = ordersQuery.data.filter(
    (order) => statusFilter === 'ALL' || order.status === statusFilter,
  )

  return (
    <section className="panel order-list">
      <div className="section-heading">
        <div>
          <p className="eyebrow">{t('Orders')}</p>
          <h2>{ordersQuery.isLoading && orders.length === 0 ? t('Orders') : t('{count} orders', { count: orders.length })}</h2>
        </div>
        <button type="button" className="secondary" onClick={() => ordersQuery.refetch()}>
          {ordersQuery.isLoading ? t('Loading...') : t('Refresh')}
        </button>
      </div>
      {ordersQuery.error ? <div className="notice">{ordersQuery.error}</div> : null}
      <div className="filterbar">
        <label>
          {t('Status')}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | OrderStatus)}
          >
            <option value="ALL">{t('All')}</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(status)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table">
        {orders.map((order) => (
          <article className="order-card" key={order.id}>
            <div className="order-row">
              <div>
                <strong>
                  #{order.id.slice(-6)} · {order.guestName ?? t('Guest customer')}
                </strong>
                <span>{order.guestEmail ?? t('No email')}</span>
                <span>
                  {(() => {
                    const p = order.payments.find((x) => x.status === 'SUCCEEDED' || x.status === 'REFUNDED') ?? order.payments.at(-1)
                    return p ? `${p.method} · ${t(p.status)}` : t('No payment')
                  })()}
                </span>
              </div>
              <span>{formatMoney(order.total, store.currency)}</span>
              <span>{formatDate(order.createdAt)}</span>
              <select
                value={order.status}
                disabled={statusMutation.isPending}
                onChange={(e) =>
                  statusMutation
                    .mutate({ orderId: order.id, status: e.target.value as OrderStatus })
                    .catch(() => undefined)
                }
              >
                {ORDER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {t(status)}
                  </option>
                ))}
              </select>
              {(order.status === 'PAID' || order.status === 'SHIPPED') &&
              order.payments.some((p) => p.method === 'VNPAY' && p.status === 'SUCCEEDED') ? (
                <button
                  type="button"
                  className="secondary"
                  disabled={refundMutation.isPending}
                  onClick={() =>
                    confirm(t('Refund {amount} to the customer through VNPAY? The order will be cancelled.', { amount: formatMoney(order.total, store.currency) })) &&
                    refundMutation.mutate(order.id).catch(() => undefined)
                  }
                >
                  {t('Refund')}
                </button>
              ) : null}
              <button
                type="button"
                className="secondary"
                onClick={() => setOpenId(openId === order.id ? null : order.id)}
              >
                {openId === order.id ? t('Hide') : t('Items')}
              </button>
            </div>
            {openId === order.id ? (
              <ul className="order-items">
                {order.items.map((item) => (
                  <li key={item.id}>
                    <span>
                      {item.productNameSnapshot}
                      {item.variantLabelSnapshot !== 'Default' ? ` (${item.variantLabelSnapshot})` : ''}
                    </span>
                    <span>
                      {item.quantity} × {formatMoney(item.unitPrice, store.currency)}
                    </span>
                  </li>
                ))}
                {Number(order.shippingFee) > 0 ? (
                  <li>
                    <span>{t('Shipping')}</span>
                    <span>{formatMoney(order.shippingFee, store.currency)}</span>
                  </li>
                ) : null}
                {Number(order.discountAmount) > 0 ? (
                  <li>
                    <span>{t('Discount {code}', { code: order.discountCode ?? '' })}</span>
                    <span>−{formatMoney(order.discountAmount, store.currency)}</span>
                  </li>
                ) : null}
                {order.note ? <li><span>{t('Note: {note}', { note: order.note })}</span></li> : null}
                {order.shippingAddress ? (
                  <li>
                    <span>{t('Ship to:')} {order.guestName} · {order.shippingPhone} · {order.shippingAddress}</span>
                  </li>
                ) : null}
                {order.carrier === 'GHN' && order.trackingCode ? (
                  <li>
                    <span>
                      GHN <strong>{order.trackingCode}</strong> · {order.shippingStatus ?? t('unknown')}
                    </span>
                    <button
                      type="button"
                      className="secondary"
                      disabled={ghnMutation.isPending}
                      onClick={() => ghnMutation.mutate({ orderId: order.id, action: 'sync' }).catch(() => undefined)}
                    >
                      {t('Sync status')}
                    </button>
                  </li>
                ) : order.shippingWard && (order.status === 'PAID' || (order.status === 'PENDING' && order.payments.some((p) => p.method === 'COD'))) ? (
                  <li>
                    <span>{t('Book this parcel with GHN (pickup at your GHN shop address)')}</span>
                    <button
                      type="button"
                      disabled={ghnMutation.isPending}
                      onClick={() => ghnMutation.mutate({ orderId: order.id, action: 'create' }).catch(() => undefined)}
                    >
                      {ghnMutation.isPending ? t('Booking...') : t('Create GHN shipment')}
                    </button>
                  </li>
                ) : null}
                {order.carrier !== 'GHN' && (order.status === 'PAID' || order.status === 'SHIPPED' || (order.status === 'PENDING' && order.payments.some((p) => p.method === 'COD'))) ? (
                  <li>
                    <ShipmentForm
                      key={order.trackingCode ?? ''}
                      order={order}
                      busy={shipMutation.isPending}
                      onSave={(carrier, trackingCode) =>
                        shipMutation.mutate({ orderId: order.id, carrier, trackingCode }).catch(() => undefined)
                      }
                    />
                  </li>
                ) : null}
              </ul>
            ) : null}
          </article>
        ))}
        {orders.length === 0 && ordersQuery.isLoading ? <div className="empty">{t('Loading...')}</div> : null}
        {orders.length === 0 && !ordersQuery.isLoading ? (
          <div className="empty">{t('No orders yet. Storefront checkout will create them here.')}</div>
        ) : null}
      </div>
    </section>
  )
}

const CARRIERS = ['GHN', 'GHTK', 'Viettel Post', 'VNPost', 'J&T Express', 'Other'] // raw values are saved to the order

// Manual shipment: the merchant books the parcel with a carrier and types the tracking code here.
function ShipmentForm({ order, busy, onSave }: { order: Order; busy: boolean; onSave: (carrier: string, trackingCode: string) => void }) {
  const [carrier, setCarrier] = useState(order.carrier ?? CARRIERS[0])
  const [trackingCode, setTrackingCode] = useState(order.trackingCode ?? '')
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(carrier, trackingCode)
      }}
    >
      <select value={carrier} onChange={(e) => setCarrier(e.target.value)} aria-label={t('Carrier')}>
        {CARRIERS.map((c) => (
          <option key={c} value={c}>{c === 'Other' ? t('Other') : c}</option>
        ))}
      </select>
      <input required placeholder={t('Tracking code')} value={trackingCode} onChange={(e) => setTrackingCode(e.target.value)} />
      <button type="submit" disabled={busy}>
        {order.trackingCode ? t('Update shipment') : t('Mark shipped')}
      </button>
    </form>
  )
}
