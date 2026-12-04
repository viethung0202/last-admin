import { useEffect, useState } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate, formatMoney } from '../lib/format'
import { t } from '../lib/i18n'
import type { Customer, MetafieldDefinition, Order, PageProps } from '../lib/types'
import { CustomFieldInput } from '../components/CustomFieldInput'

type CustomerDetail = Omit<Customer, 'orderCount' | 'totalSpent' | 'lastOrderAt'> & {
  orders: Order[]
}

export function CustomersPage({ store, token, notify }: PageProps) {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const base = `/stores/${store.slug}/customers`

  const customersQuery = useQuery<Customer[]>(
    ['customers', store.slug],
    () => apiRequest(base, { token }),
    { initialData: [] },
  )
  const detailQuery = useQuery<CustomerDetail | null>(
    ['customer', selectedId],
    () => apiRequest(`${base}/${selectedId}`, { token }),
    { enabled: Boolean(selectedId), initialData: null },
  )

  const term = search.trim().toLowerCase()
  const customers = customersQuery.data.filter(
    (customer) =>
      customer.email.includes(term) || customer.name.toLowerCase().includes(term),
  )
  const detail = selectedId && detailQuery.data?.id === selectedId ? detailQuery.data : null

  return (
    <section className="content-grid">
      <section className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{t('Customers')}</p>
            <h2>{customersQuery.isLoading && customers.length === 0 ? t('Customers') : t('{count} customers', { count: customers.length })}</h2>
          </div>
          <button type="button" className="secondary" onClick={() => customersQuery.refetch()}>
            {customersQuery.isLoading ? t('Loading...') : t('Refresh')}
          </button>
        </div>
        {customersQuery.error ? <div className="notice">{customersQuery.error}</div> : null}
        <div className="filterbar">
          <label>
            {t('Search')}
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Name or email')}
            />
          </label>
        </div>
        <div className="table">
          {customers.map((customer) => (
            <button
              type="button"
              className={selectedId === customer.id ? 'customer-row selected' : 'customer-row'}
              key={customer.id}
              onClick={() => setSelectedId(customer.id)}
            >
              <span>
                <strong>
                  {customer.name}
                  {customer.b2bDiscount ? <span className="status"> B2B −{Number(customer.b2bDiscount)}%</span> : null}
                </strong>
                <small>{customer.companyName ? `${customer.companyName} · ` : ''}{customer.email}</small>
              </span>
              <span>{t('{count} orders', { count: customer.orderCount })}</span>
              <span>{formatMoney(customer.totalSpent, store.currency)}</span>
            </button>
          ))}
          {customers.length === 0 && customersQuery.isLoading ? <div className="empty">{t('Loading...')}</div> : null}
          {customers.length === 0 && !customersQuery.isLoading ? (
            <div className="empty">{t('Customers appear after their first checkout.')}</div>
          ) : null}
        </div>
      </section>

      <section className="panel">
        {detail ? (
          <>
            <p className="eyebrow">{t('Customer')}</p>
            <h2>{detail.name}</h2>
            <div className="settings-list">
              <div>
                <span>{t('Email')}</span>
                <strong>{detail.email}</strong>
              </div>
              <div>
                <span>{t('Customer since')}</span>
                <strong>{formatDate(detail.createdAt)}</strong>
              </div>
            </div>
            <B2bForm
              key={detail.id}
              customer={detail}
              base={base}
              slug={store.slug}
              token={token}
              notify={notify}
              onSaved={() => Promise.all([detailQuery.refetch(), customersQuery.refetch()])}
            />
            <h3>{t('Orders')}</h3>
            <div className="table">
              {detail.orders.map((order) => (
                <div className="list-row" key={order.id}>
                  <div>
                    <strong>#{order.id.slice(-6)}</strong>
                    <span>{formatDate(order.createdAt)}</span>
                  </div>
                  <span>{formatMoney(order.total, store.currency)}</span>
                  <span className="status">{t(order.status)}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="empty">{t('Select a customer to see their orders.')}</div>
        )}
      </section>
    </section>
  )
}

type B2bProps = {
  customer: CustomerDetail
  base: string
  slug: string
  token: string
  notify: PageProps['notify']
  onSaved: () => Promise<unknown>
}

// wholesale terms: company info + a percent off every product, applied at checkout when they sign in
function B2bForm({ customer, base, slug, token, notify, onSaved }: B2bProps) {
  const initial = () => ({
    companyName: customer.companyName ?? '',
    taxCode: customer.taxCode ?? '',
    b2bDiscount: customer.b2bDiscount ? String(Number(customer.b2bDiscount)) : '',
    metafields: customer.metafields ?? {},
  })
  const [form, setForm] = useState(initial)
  useEffect(() => setForm(initial()), [customer]) // eslint-disable-line react-hooks/exhaustive-deps
  // customer metafields (Settings → Custom data → Customers), saved with the B2B terms
  const defsQuery = useQuery<MetafieldDefinition[]>(['metafields', slug, 'CUSTOMER'], () => apiRequest(`/stores/${slug}/metafields?owner=CUSTOMER`), { initialData: [] })
  const saveMutation = useMutation<typeof form, unknown>(
    (input) =>
      apiRequest(`${base}/${customer.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ ...input, b2bDiscount: input.b2bDiscount || null, metafields: Object.fromEntries(defsQuery.data.map((d) => [d.key, input.metafields[d.key] ?? null])) }),
      }),
    {
      onSuccess: async () => {
        notify(t('Customer saved'))
        await onSaved()
      },
      onError: notify,
    },
  )

  return (
    <form
      className="form-grid b2b-form"
      onSubmit={(event) => {
        event.preventDefault()
        saveMutation.mutate(form).catch(() => undefined)
      }}
    >
      <h3>{t('Wholesale (B2B)')}</h3>
      <label>
        {t('Company')}
        <input value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
      </label>
      <label>
        {t('Tax code')}
        <input value={form.taxCode} onChange={(e) => setForm({ ...form, taxCode: e.target.value })} />
      </label>
      <label>
        {t('Wholesale discount (%)')}
        <input
          type="number"
          min="0"
          max="99.99"
          step="0.01"
          placeholder={t('Empty = retail price')}
          value={form.b2bDiscount}
          onChange={(e) => setForm({ ...form, b2bDiscount: e.target.value })}
        />
      </label>
      {form.b2bDiscount && !customer.passwordSetAt ? (
        <small className="notice">{t('This customer has no storefront account yet. The discount applies once they register with {email}.', { email: customer.email })}</small>
      ) : null}
      {defsQuery.data.length > 0 ? <h3>{t('Metafields')}</h3> : null}
      {defsQuery.data.map((d) => (
        <CustomFieldInput
          key={d.id}
          field={d}
          value={form.metafields[d.key]}
          onChange={(v) => setForm({ ...form, metafields: { ...form.metafields, [d.key]: v } })}
          slug={slug}
          token={token}
          notify={notify}
        />
      ))}
      <button type="submit" disabled={saveMutation.isPending}>
        {t('Save')}
      </button>
    </form>
  )
}
