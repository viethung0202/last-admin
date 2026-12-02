import { useState } from 'react'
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
        notify('Order status updated')
        await ordersQuery.refetch()
      },
      onError: notify,
    },
  )

  const shipMutation = useMutation<{ orderId: string; carrier: string; trackingCode: string }, Order>(
    ({ orderId, ...body }) => apiRequest(`${base}/${orderId}/shipment`, { method: 'PATCH', token, body: JSON.stringify(body) }),
    {
      onSuccess: async () => {
        notify('Shipment saved. The order is SHIPPED.')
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
        notify(action === 'create' ? `GHN shipment ${order.trackingCode} created` : `GHN status: ${order.shippingStatus}`)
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
        notify('Refunded through VNPAY. The order is cancelled and stock returned.')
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
          <p className="eyebrow">Orders</p>
          <h2>{orders.length} orders</h2>
        </div>
        <button type="button" className="secondary" onClick={() => ordersQuery.refetch()}>
          {ordersQuery.isLoading ? 'Loading...' : 'Refresh'}
        </button>
      </div>
      {ordersQuery.error ? <div className="notice">{ordersQuery.error}</div> : null}
      <div className="filterbar">
        <label>
          Status
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | OrderStatus)}
          >
            <option value="ALL">All</option>
            {ORDER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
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
                  #{order.id.slice(-6)} · {order.guestName ?? 'Guest customer'}
                </strong>
                <span>{order.guestEmail ?? 'No email'}</span>
                <span>
                  {(() => {
                    const p = order.payments.find((x) => x.status === 'SUCCEEDED' || x.status === 'REFUNDED') ?? order.payments.at(-1)
                    return p ? `${p.method} · ${p.status}` : 'No payment'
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
                    {status}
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
                    confirm(`Refund ${formatMoney(order.total, store.currency)} to the customer through VNPAY? The order will be cancelled.`) &&
                    refundMutation.mutate(order.id).catch(() => undefined)
                  }
                >
                  Refund
                </button>
              ) : null}
              <button
                type="button"
                className="secondary"
                onClick={() => setOpenId(openId === order.id ? null : order.id)}
              >
                {openId === order.id ? 'Hide' : 'Items'}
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
                    <span>Shipping</span>
                    <span>{formatMoney(order.shippingFee, store.currency)}</span>
                  </li>
                ) : null}
                {Number(order.discountAmount) > 0 ? (
                  <li>
                    <span>Discount {order.discountCode}</span>
                    <span>−{formatMoney(order.discountAmount, store.currency)}</span>
                  </li>
                ) : null}
                {order.note ? <li><span>Note: {order.note}</span></li> : null}
                {order.shippingAddress ? (
                  <li>
                    <span>Ship to: {order.guestName} · {order.shippingPhone} · {order.shippingAddress}</span>
                  </li>
                ) : null}
                {order.carrier === 'GHN' && order.trackingCode ? (
                  <li>
                    <span>
                      GHN <strong>{order.trackingCode}</strong> · {order.shippingStatus ?? 'unknown'}
                    </span>
                    <button
                      type="button"
                      className="secondary"
                      disabled={ghnMutation.isPending}
                      onClick={() => ghnMutation.mutate({ orderId: order.id, action: 'sync' }).catch(() => undefined)}
                    >
                      Sync status
                    </button>
                  </li>
                ) : order.shippingWard && (order.status === 'PAID' || (order.status === 'PENDING' && order.payments.some((p) => p.method === 'COD'))) ? (
                  <li>
                    <span>Book this parcel with GHN (pickup at your GHN shop address)</span>
                    <button
                      type="button"
                      disabled={ghnMutation.isPending}
                      onClick={() => ghnMutation.mutate({ orderId: order.id, action: 'create' }).catch(() => undefined)}
                    >
                      {ghnMutation.isPending ? 'Booking...' : 'Create GHN shipment'}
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
        {orders.length === 0 ? (
          <div className="empty">No orders yet. Storefront checkout will create them here.</div>
        ) : null}
      </div>
    </section>
  )
}

const CARRIERS = ['GHN', 'GHTK', 'Viettel Post', 'VNPost', 'J&T Express', 'Other']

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
      <select value={carrier} onChange={(e) => setCarrier(e.target.value)} aria-label="Carrier">
        {CARRIERS.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      <input required placeholder="Tracking code" value={trackingCode} onChange={(e) => setTrackingCode(e.target.value)} />
      <button type="submit" disabled={busy}>
        {order.trackingCode ? 'Update shipment' : 'Mark shipped'}
      </button>
    </form>
  )
}
