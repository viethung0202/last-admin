import { useState } from 'react'
import type { FormEvent } from 'react'
import { CustomFieldInput } from '../components/CustomFieldInput'
import { LanguageSelect } from '../components/LanguageSelect'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import type { Domain, Member, MetafieldDefinition, MetafieldOwner, MetafieldType, MetaobjectDefinition, PageProps, PaymentMethods, Role, Store } from '../lib/types'

type Props = PageProps & { onStoreUpdated: (store: Store) => void }

export function SettingsPage({ store, token, notify, onStoreUpdated }: Props) {
  const isOwner = store.role === 'OWNER'
  return (
    <section className="settings-stack">
      {!isOwner ? (
        <div className="notice">{t('Only the store owner can change settings. You have STAFF access.')}</div>
      ) : null}
      <section className="panel settings-panel">
        <p className="eyebrow">{t('Preferences')}</p>
        <h2>{t('Admin language')}</h2>
        <LanguageSelect />
        <small className="muted">{t('Only changes this browser. Your storefront text is not affected.')}</small>
      </section>
      <GeneralSettings {...{ store, token, notify, onStoreUpdated, isOwner }} />
      <DomainSettings {...{ store, token, notify, isOwner, onStoreUpdated }} />
      <StaffSettings {...{ store, token, notify, isOwner }} />
      <PaymentSettings {...{ store, token, notify, isOwner }} />
      <ShippingSettings {...{ store, token, notify, isOwner }} />
      <CustomDataSettings {...{ store, token, notify, isOwner }} />
      <MetaobjectSettings {...{ store, token, notify, isOwner }} />
    </section>
  )
}

type SectionProps = PageProps & { isOwner: boolean }

function GeneralSettings({
  store,
  token,
  notify,
  onStoreUpdated,
  isOwner,
}: SectionProps & { onStoreUpdated: (store: Store) => void }) {
  const [form, setForm] = useState({ name: store.name, currency: store.currency, shippingFee: store.shippingFee ?? '0', b2bMinOrder: store.b2bMinOrder ?? '0' })
  const saveMutation = useMutation<typeof form, Omit<Store, 'role'>>(
    (input) =>
      apiRequest(`/stores/${store.slug}`, { method: 'PATCH', token, body: JSON.stringify(input) }),
    {
      onSuccess: (saved) => {
        onStoreUpdated({ ...saved, role: store.role })
        notify(t('Store settings saved'))
      },
      onError: notify,
    },
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    saveMutation.mutate(form).catch(() => undefined)
  }

  return (
    <form className="panel settings-panel" onSubmit={submit}>
      <p className="eyebrow">{t('General')}</p>
      <h2>{t('Store details')}</h2>
      <div className="form-row">
        <label>
          {t('Store name')}
          <input
            value={form.name}
            disabled={!isOwner}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label>
          {t('Currency')}
          <select
            value={form.currency}
            disabled={!isOwner}
            onChange={(e) => setForm({ ...form, currency: e.target.value })}
          >
            {['VND', 'USD', 'EUR'].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <label>
          {t('Shipping fee per order')}
          <input
            type="number"
            min="0"
            step="any"
            value={form.shippingFee}
            disabled={!isOwner}
            onChange={(e) => setForm({ ...form, shippingFee: e.target.value })}
          />
        </label>
        <label>
          {t('Wholesale minimum order')}
          <input
            type="number"
            min="0"
            step="any"
            value={form.b2bMinOrder}
            disabled={!isOwner}
            onChange={(e) => setForm({ ...form, b2bMinOrder: e.target.value })}
          />
        </label>
        <button type="submit" disabled={!isOwner || saveMutation.isPending}>
          {t('Save')}
        </button>
      </div>
      <small className="muted">
        {t('Shipping fee 0 means free shipping. Slug')} <strong>{store.slug}</strong>{' '}
        {t('is fixed: it is the default storefront subdomain. Changing currency does not convert existing prices. Wholesale minimum applies to B2B customers only (0 = none).')}
      </small>
    </form>
  )
}

function DomainSettings({
  store,
  token,
  notify,
  isOwner,
  onStoreUpdated,
}: SectionProps & { onStoreUpdated: (store: Store) => void }) {
  const [hostname, setHostname] = useState('')
  const base = `/stores/${store.slug}/domains`
  const domainsQuery = useQuery<Domain[]>(
    ['domains', store.slug],
    () => apiRequest(base, { token }),
    { initialData: [] },
  )
  // custom domains CNAME to the store's own platform subdomain (wildcard DNS points it at the server)
  const platformHost = domainsQuery.data.find((d) => d.hostname.startsWith(`${store.slug}.`))?.hostname
  const domainMutation = useMutation<
    { action: 'add' | 'primary' | 'verify' | 'remove'; id?: string },
    Domain | Domain[]
  >(
    ({ action, id }) =>
      action === 'add'
        ? apiRequest(base, { method: 'POST', token, body: JSON.stringify({ hostname }) })
        : apiRequest(action === 'remove' ? `${base}/${id}` : `${base}/${id}/${action}`, {
            method: action === 'remove' ? 'DELETE' : 'POST',
            token,
          }),
    {
      onSuccess: async (_data, input) => {
        if (input.action === 'add') {
          setHostname('')
        }
        notify(t('Domains updated'))
        // keep the topbar's primary hostname in sync
        onStoreUpdated({ ...store, domains: await apiRequest<Domain[]>(base, { token }) })
        await domainsQuery.refetch()
      },
      onError: notify,
    },
  )

  return (
    <section className="panel settings-panel">
      <p className="eyebrow">{t('Domains')}</p>
      <h2>{t('Where customers find the store')}</h2>
      <div className="table">
        {domainsQuery.data.map((domain) => (
          <div className="list-row" key={domain.id}>
            <div>
              <strong>{domain.hostname}</strong>
              {domain.isPrimary ? <span className="status active">{t('Primary')}</span> : null}
              {domain.verifyRecord ? (
                <>
                  <span className="status">{t('Not verified')}</span>
                  <small className="muted domain-dns">
                    {t('Add a TXT record')} <code>{domain.verifyRecord.name}</code> = <code>{domain.verifyRecord.value}</code>
                    {platformHost ? (
                      <>
                        {', '}
                        {t('then a CNAME from')} <code>{domain.hostname}</code> {t('to')} <code>{platformHost}</code>
                      </>
                    ) : null}
                  </small>
                </>
              ) : null}
            </div>
            {isOwner && !domain.isPrimary ? (
              <div className="row-actions">
                <button
                  type="button"
                  onClick={() =>
                    domainMutation.mutate({ action: domain.verifyRecord ? 'verify' : 'primary', id: domain.id }).catch(() => undefined)
                  }
                >
                  {domain.verifyRecord ? t('Verify') : t('Make primary')}
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => domainMutation.mutate({ action: 'remove', id: domain.id }).catch(() => undefined)}
                >
                  {t('Remove')}
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {isOwner ? (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault()
            domainMutation.mutate({ action: 'add' }).catch(() => undefined)
          }}
        >
          <input
            value={hostname}
            onChange={(e) => setHostname(e.target.value)}
            placeholder="shop.yourbrand.com"
          />
          <button type="submit" disabled={domainMutation.isPending || !hostname.trim()}>
            {t('Add domain')}
          </button>
        </form>
      ) : null}
      <small className="muted">
        {t('A custom domain works once its TXT record is verified. HTTPS for custom domains is not set up yet.')}
      </small>
    </section>
  )
}

function StaffSettings({ store, token, notify, isOwner }: SectionProps) {
  const [form, setForm] = useState<{ email: string; role: Role }>({ email: '', role: 'STAFF' })
  const base = `/stores/${store.slug}/members`
  const membersQuery = useQuery<Member[]>(
    ['members', store.slug],
    () => apiRequest(base, { token }),
    { initialData: [] },
  )
  const memberMutation = useMutation<
    { action: 'add' } | { action: 'role'; userId: string; role: Role } | { action: 'remove'; userId: string },
    Member[]
  >(
    (input) =>
      input.action === 'add'
        ? apiRequest(base, { method: 'POST', token, body: JSON.stringify(form) })
        : input.action === 'role'
          ? apiRequest(`${base}/${input.userId}`, {
              method: 'PATCH',
              token,
              body: JSON.stringify({ role: input.role }),
            })
          : apiRequest(`${base}/${input.userId}`, { method: 'DELETE', token }),
    {
      onSuccess: (members, input) => {
        membersQuery.setData(members)
        if (input.action === 'add') {
          setForm({ email: '', role: 'STAFF' })
        }
        notify(t('Staff updated'))
      },
      onError: notify,
    },
  )

  return (
    <section className="panel settings-panel">
      <p className="eyebrow">{t('Staff & permissions')}</p>
      <h2>{t('Who can manage this store')}</h2>
      <div className="table">
        {membersQuery.data.map((member) => (
          <div className="list-row" key={member.userId}>
            <div>
              <strong>{member.user.name}</strong>
              <span>{member.user.email}</span>
            </div>
            <select
              value={member.role}
              disabled={!isOwner || memberMutation.isPending}
              onChange={(e) =>
                memberMutation
                  .mutate({ action: 'role', userId: member.userId, role: e.target.value as Role })
                  .catch(() => undefined)
              }
            >
              <option value="OWNER">{t('Owner')}</option>
              <option value="STAFF">{t('Staff')}</option>
            </select>
            {isOwner ? (
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (confirm(t('Remove {email} from this store?', { email: member.user.email }))) {
                    memberMutation.mutate({ action: 'remove', userId: member.userId }).catch(() => undefined)
                  }
                }}
              >
                {t('Remove')}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {isOwner ? (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault()
            memberMutation.mutate({ action: 'add' }).catch(() => undefined)
          }}
        >
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="teammate@email.com"
          />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            <option value="STAFF">{t('Staff')}</option>
            <option value="OWNER">{t('Owner')}</option>
          </select>
          <button type="submit" disabled={memberMutation.isPending || !form.email.trim()}>
            {t('Add')}
          </button>
        </form>
      ) : null}
      <small className="muted">
        {t('Staff manage products, collections, orders and customers. Owners also manage settings, domains, staff and payments. The person must register a Hula account first.')}
      </small>
    </section>
  )
}

function PaymentSettings({ store, token, notify, isOwner }: SectionProps) {
  const base = `/stores/${store.slug}/payment-methods`
  const methodsQuery = useQuery<PaymentMethods>(
    ['payment-methods', store.slug],
    () => apiRequest(base),
    { initialData: { COD: false, VNPAY: false, vnpayAvailable: false } },
  )
  const saveMutation = useMutation<Partial<Record<'COD' | 'VNPAY', boolean>>, PaymentMethods>(
    (input) => apiRequest(base, { method: 'PUT', token, body: JSON.stringify(input) }),
    {
      onSuccess: (data) => {
        methodsQuery.setData(data)
        notify(t('Payment methods saved'))
      },
      onError: notify,
    },
  )
  const methods = methodsQuery.data

  return (
    <section className="panel settings-panel">
      <p className="eyebrow">{t('Payments')}</p>
      <h2>{t('Checkout methods')}</h2>
      <div className="check-list">
        <label className="check-row">
          <input
            type="checkbox"
            checked={methods.COD}
            disabled={!isOwner || saveMutation.isPending}
            onChange={(e) => saveMutation.mutate({ COD: e.target.checked }).catch(() => undefined)}
          />
          <span>{t('Cash on delivery (COD)')}</span>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={methods.VNPAY}
            disabled={!isOwner || saveMutation.isPending || !methods.vnpayAvailable}
            onChange={(e) => saveMutation.mutate({ VNPAY: e.target.checked }).catch(() => undefined)}
          />
          <span>VNPAY Sandbox</span>
        </label>
        {!methods.vnpayAvailable ? (
          <small className="muted">{t('VNPAY needs a VND store and platform VNPAY config.')}</small>
        ) : null}
      </div>
    </section>
  )
}

type GhnStatus = { connected: boolean; shopId: number | null; shopName?: string }

// The store's own GHN account: when connected, checkout asks province + ward and GHN quotes the fee.
function ShippingSettings({ store, token, notify, isOwner }: SectionProps) {
  const base = `/stores/${store.slug}/shipping/ghn`
  const [form, setForm] = useState({ token: '', shopId: '' })
  const statusQuery = useQuery<GhnStatus>(['ghn', store.slug], () => apiRequest(base, { token }), {
    initialData: { connected: false, shopId: null },
  })
  const saveMutation = useMutation<'connect' | 'disconnect', GhnStatus>(
    (action) =>
      action === 'connect'
        ? apiRequest(base, { method: 'PUT', token, body: JSON.stringify({ token: form.token, shopId: Number(form.shopId) }) })
        : apiRequest(base, { method: 'DELETE', token }),
    {
      onSuccess: (data) => {
        statusQuery.setData(data)
        setForm({ token: '', shopId: '' })
        notify(data.connected ? t('GHN connected') + (data.shopName ? `: ${data.shopName}` : '') : t('GHN disconnected'))
      },
      onError: notify,
    },
  )
  const ghn = statusQuery.data

  return (
    <section className="panel settings-panel">
      <p className="eyebrow">{t('Shipping')}</p>
      <h2>Giao Hàng Nhanh (GHN)</h2>
      {ghn.connected ? (
        <div className="inline-form">
          <span>
            {t('Connected to GHN shop')} <strong>{ghn.shopId}</strong>. {t("Checkout quotes the fee by the customer's address.")}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={!isOwner || saveMutation.isPending}
            onClick={() => saveMutation.mutate('disconnect').catch(() => undefined)}
          >
            {t('Disconnect')}
          </button>
        </div>
      ) : (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault()
            saveMutation.mutate('connect').catch(() => undefined)
          }}
        >
          <input
            type="password"
            placeholder={t('GHN API token')}
            autoComplete="off"
            required
            disabled={!isOwner}
            value={form.token}
            onChange={(e) => setForm({ ...form, token: e.target.value })}
          />
          <input
            placeholder="ShopId"
            inputMode="numeric"
            required
            disabled={!isOwner}
            value={form.shopId}
            onChange={(e) => setForm({ ...form, shopId: e.target.value })}
          />
          <button type="submit" disabled={!isOwner || saveMutation.isPending}>
            {saveMutation.isPending ? t('Checking...') : t('Connect')}
          </button>
        </form>
      )}
      <small className="muted">
        {t('Not connected: every order pays the flat shipping fee from Store details. Token and ShopId are in your GHN account (test environment: 5sao.ghn.dev, Account → Security → Token API). The token is checked with GHN and never shown again.')}
      </small>
    </section>
  )
}

const FIELD_TYPES: Array<{ value: MetafieldType; label: string }> = [
  { value: 'TEXT', label: t('Text') },
  { value: 'NUMBER', label: t('Number') },
  { value: 'BOOLEAN', label: t('True / false') },
  { value: 'DATE', label: t('Date') },
  { value: 'IMAGE', label: t('Image') },
  { value: 'METAOBJECT', label: t('Metaobject reference') },
]
const OWNERS: Array<{ value: MetafieldOwner; label: string }> = [
  { value: 'PRODUCT', label: t('Products') },
  { value: 'COLLECTION', label: t('Collections') },
  { value: 'CUSTOMER', label: t('Customers') },
]

// Shopify-style metafield definitions: extra fields on products (shown on the product page), collections
// (shown on the collection page) or customers (admin only). METAOBJECT fields point to one metaobject entry.
function CustomDataSettings({ store, token, notify, isOwner }: SectionProps) {
  const base = `/stores/${store.slug}/metafields`
  const [owner, setOwner] = useState<MetafieldOwner>('PRODUCT')
  const [form, setForm] = useState({ name: '', type: 'TEXT' as MetafieldType, refType: '' })
  const fieldsQuery = useQuery<MetafieldDefinition[]>(['metafields', store.slug, owner], () => apiRequest(`${base}?owner=${owner}`, { token }), { initialData: [] })
  const typesQuery = useQuery<MetaobjectDefinition[]>(['metaobjects', store.slug, form.type], () => (form.type === 'METAOBJECT' ? apiRequest(`/stores/${store.slug}/metaobjects`, { token }) : Promise.resolve([])), { initialData: [] })
  const fieldMutation = useMutation<{ remove?: string }, unknown>(
    ({ remove }) =>
      remove
        ? apiRequest(`${base}/${remove}`, { method: 'DELETE', token })
        : apiRequest(base, { method: 'POST', token, body: JSON.stringify({ ...form, owner }) }),
    {
      onSuccess: async (_data, input) => {
        if (!input.remove) setForm({ name: '', type: 'TEXT', refType: '' })
        notify(input.remove ? t('Field deleted') : t('Field added'))
        await fieldsQuery.refetch()
      },
      onError: notify,
    },
  )

  return (
    <section className="panel settings-panel">
      <p className="eyebrow">{t('Custom data')}</p>
      <h2>{t('Metafields')}</h2>
      <div className="inline-form" role="group">
        {OWNERS.map((o) => (
          <button type="button" key={o.value} className={owner === o.value ? '' : 'secondary'} onClick={() => setOwner(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="table">
        {fieldsQuery.data.map((field) => (
          <div className="list-row" key={field.id}>
            <div>
              <strong>{field.name}</strong>
              <span>
                {field.key} · {FIELD_TYPES.find((f) => f.value === field.type)?.label}
                {field.refType ? ` → ${field.refType}` : ''}
              </span>
            </div>
            <button
              type="button"
              className="secondary"
              disabled={!isOwner || fieldMutation.isPending}
              onClick={() => {
                if (confirm(t('Delete "{name}"? Values already saved on products are hidden.', { name: field.name }))) {
                  fieldMutation.mutate({ remove: field.id }).catch(() => undefined)
                }
              }}
            >
              {t('Delete')}
            </button>
          </div>
        ))}
        {fieldsQuery.data.length === 0 ? <div className="empty">{t('No custom fields yet. Example: Material, Origin, Care instructions.')}</div> : null}
      </div>
      <form
        className="form-row"
        onSubmit={(event) => {
          event.preventDefault()
          fieldMutation.mutate({}).catch(() => undefined)
        }}
      >
        <label>
          {t('Field name')}
          <input value={form.name} disabled={!isOwner} placeholder={t('Material')} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label>
          {t('Type')}
          <select value={form.type} disabled={!isOwner} onChange={(e) => setForm({ ...form, type: e.target.value as MetafieldType })}>
            {FIELD_TYPES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        {form.type === 'METAOBJECT' ? (
          <label>
            {t('Metaobject')}
            <select value={form.refType} disabled={!isOwner} onChange={(e) => setForm({ ...form, refType: e.target.value })}>
              <option value="">—</option>
              {typesQuery.data.map((m) => (
                <option key={m.id} value={m.type}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="submit" disabled={!isOwner || !form.name.trim() || (form.type === 'METAOBJECT' && !form.refType) || fieldMutation.isPending}>
          {t('Add field')}
        </button>
      </form>
      <small className="muted">
        {t(owner === 'PRODUCT' ? 'Products get an input for each field; filled values show on the storefront product page.'
          : owner === 'COLLECTION' ? 'Collections get an input for each field (Collections → Fields); filled values show on the collection page.'
          : 'Customers get an input for each field (Customers → select one). Only staff see these values.')}
      </small>
    </section>
  )
}

type NewField = { name: string; type: MetafieldType }
type Values = Record<string, string | number | boolean>

// Shopify-style metaobjects: custom content types (Team member, FAQ, Testimonial...) whose entries
// the Metaobjects block shows on builder pages. Owner defines types; staff add entries.
function MetaobjectSettings({ store, token, notify, isOwner }: SectionProps) {
  const base = `/stores/${store.slug}/metaobjects`
  const empty = { name: '', fields: [{ name: '', type: 'TEXT' as MetafieldType }] as NewField[] }
  const [form, setForm] = useState(empty)
  const [open, setOpen] = useState('') // definition id whose entries are shown
  const [entry, setEntry] = useState<{ id?: string; values: Values } | null>(null)
  const listQuery = useQuery<MetaobjectDefinition[]>(['metaobjects', store.slug], () => apiRequest(base, { token }), { initialData: [] })
  const run = (call: () => Promise<unknown>, message: string, after?: () => void) =>
    call()
      .then(async () => {
        after?.()
        notify(t(message))
        await listQuery.refetch()
      })
      .catch((err: unknown) => notify(err instanceof Error ? err.message : String(err)))
  const setField = (i: number, patch: Partial<NewField>) =>
    setForm({ ...form, fields: form.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) })

  const create = (event: FormEvent) => {
    event.preventDefault()
    const body = { name: form.name, fields: form.fields.filter((f) => f.name.trim()) }
    run(() => apiRequest(base, { method: 'POST', token, body: JSON.stringify(body) }), 'Metaobject created', () => setForm(empty))
  }
  const saveEntry = (def: MetaobjectDefinition) => {
    if (!entry) return
    const values = Object.fromEntries(def.fields.map((f) => [f.key, entry.values[f.key] ?? null]))
    const url = entry.id ? `${base}/${def.id}/entries/${entry.id}` : `${base}/${def.id}/entries`
    run(() => apiRequest(url, { method: entry.id ? 'PUT' : 'POST', token, body: JSON.stringify({ values }) }), 'Entry saved', () => setEntry(null))
  }

  return (
    <section className="panel settings-panel">
      <p className="eyebrow">{t('Custom data')}</p>
      <h2>{t('Metaobjects')}</h2>
      <div className="table">
        {listQuery.data.map((def) => {
          const title = def.fields.find((f) => f.type === 'TEXT')
          return (
            <div key={def.id}>
              <div className="list-row">
                <div>
                  <strong>{def.name}</strong>
                  <span>
                    {def.type} · {def.fields.map((f) => f.name).join(', ')} · {t('{count} entries', { count: def.entries.length })}
                  </span>
                </div>
                <div className="inline-form">
                  <button type="button" className="secondary" onClick={() => { setOpen(open === def.id ? '' : def.id); setEntry(null) }}>
                    {open === def.id ? t('Close') : t('Entries')}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!isOwner}
                    onClick={() => {
                      if (confirm(t('Delete "{name}" and all its entries?', { name: def.name }))) {
                        run(() => apiRequest(`${base}/${def.id}`, { method: 'DELETE', token }), 'Metaobject deleted')
                      }
                    }}
                  >
                    {t('Delete')}
                  </button>
                </div>
              </div>
              {open === def.id ? (
                <div className="metaobject-entries">
                  {def.entries.map((e) => (
                    <div className="list-row" key={e.id}>
                      <div>
                        <strong>{String((title && e.values[title.key]) ?? Object.values(e.values)[0] ?? '—')}</strong>
                      </div>
                      <div className="inline-form">
                        <button type="button" className="secondary" onClick={() => setEntry({ id: e.id, values: e.values })}>
                          {t('Edit')}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => confirm(t('Delete this entry?')) && run(() => apiRequest(`${base}/${def.id}/entries/${e.id}`, { method: 'DELETE', token }), 'Entry deleted')}
                        >
                          {t('Delete')}
                        </button>
                      </div>
                    </div>
                  ))}
                  {entry ? (
                    <form className="form-grid" onSubmit={(ev) => { ev.preventDefault(); saveEntry(def) }}>
                      {def.fields.map((f) => (
                        <CustomFieldInput
                          key={f.key}
                          field={f}
                          value={entry.values[f.key]}
                          onChange={(v) => setEntry({ ...entry, values: { ...entry.values, [f.key]: v } })}
                          slug={store.slug}
                          token={token}
                          notify={notify}
                        />
                      ))}
                      <div className="inline-form">
                        <button type="submit">{t('Save entry')}</button>
                        <button type="button" className="secondary" onClick={() => setEntry(null)}>{t('Cancel')}</button>
                      </div>
                    </form>
                  ) : (
                    <button type="button" onClick={() => setEntry({ values: {} })}>{t('Add entry')}</button>
                  )}
                </div>
              ) : null}
            </div>
          )
        })}
        {listQuery.data.length === 0 ? <div className="empty">{t('No metaobjects yet. Example: Team member (Name, Photo, Role), FAQ (Question, Answer).')}</div> : null}
      </div>
      {isOwner ? (
        <form className="form-grid" onSubmit={create}>
          <label>
            {t('Metaobject name')}
            <input value={form.name} placeholder={t('Team member')} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          {form.fields.map((f, i) => (
            <div className="form-row" key={i}>
              <label>
                {t('Field name')}
                <input value={f.name} onChange={(e) => setField(i, { name: e.target.value })} />
              </label>
              <label>
                {t('Type')}
                <select value={f.type} onChange={(e) => setField(i, { type: e.target.value as MetafieldType })}>
                  {FIELD_TYPES.filter((o) => o.value !== 'METAOBJECT').map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="secondary" disabled={form.fields.length === 1} onClick={() => setForm({ ...form, fields: form.fields.filter((_, j) => j !== i) })}>
                {t('Remove')}
              </button>
            </div>
          ))}
          <div className="inline-form">
            <button type="button" className="secondary" onClick={() => setForm({ ...form, fields: [...form.fields, { name: '', type: 'TEXT' }] })}>
              {t('Add field')}
            </button>
            <button type="submit" disabled={!form.name.trim() || !form.fields.some((f) => f.name.trim())}>
              {t('Create metaobject')}
            </button>
          </div>
        </form>
      ) : null}
      <small className="muted">{t('Show entries on a page with the Metaobjects block in the page builder.')}</small>
    </section>
  )
}
