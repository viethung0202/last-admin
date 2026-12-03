import { useMemo, useState } from "react"
import type { ReactNode } from "react"
import { Puck } from '@puckeditor/core'
import type { Config, Data } from '@puckeditor/core'
import '@puckeditor/core/puck.css'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { formatDate, formatMoney } from '../lib/format'
import type { Collection, PageDetail, PageProps, Product, TemplateDetail } from '../lib/types'
import { accentVars, createSections, pageRoot } from '../builder/sections'
import { AiSectionPanel } from '../builder/AiSection'
import { lang, t } from '../lib/i18n'
import { puckVi } from '../lib/vi/puck'

const puckDictionary = lang === 'vi' ? puckVi : undefined

const VIEWPORTS = [
  { width: 390, height: 'auto' as const, label: t('Mobile'), icon: 'Smartphone' as const },
  { width: 768, height: 'auto' as const, label: t('Tablet'), icon: 'Tablet' as const },
  { width: 1280, height: 'auto' as const, label: t('Desktop'), icon: 'Monitor' as const },
]

// sections.tsx is shared byte-for-byte with the storefront, so its English labels are translated here
type FieldMap = ReturnType<typeof createSections>[string]['fields']
function translateFields(fields: FieldMap): FieldMap {
  return Object.fromEntries(
    Object.entries(fields).map(([key, f]) => [key, 'options' in f ? { ...f, label: t(f.label), options: f.options.map((o) => ({ ...o, label: t(o.label) })) } : { ...f, label: t(f.label) }]),
  )
}

function builderConfig(ctx: Parameters<typeof createSections>[0], accent?: string): Config {
  const vars = accentVars(accent)
  const sections = createSections(ctx)
  return {
    components: Object.fromEntries(
      Object.entries(sections).map(([type, s]) => [
        type,
        { label: t(s.label), fields: translateFields(s.fields), defaultProps: s.defaultProps, render: s.render },
      ]),
    ),
    root: {
      fields: translateFields(pageRoot.fields),
      defaultProps: pageRoot.defaultProps,
      // preview with the Theme settings accent colour, like the storefront
      render: (props: { children: ReactNode; palette?: string; font?: string }) => (
        <div className={vars ? 'sf-root has-accent' : 'sf-root'} style={vars}>
          {pageRoot.render(props)}
        </div>
      ),
    },
  } as Config
}

// Full-screen theme editor (Shopify "Customize"): drag sections, edit props, preview
// per viewport, save the draft, publish an immutable version, restore an old one.
export function PageEditorPage({ store, token, notify, param }: PageProps) {
  const base = `/stores/${store.slug}/pages/${param}`
  const [dirty, setDirty] = useState(false)
  // bumps when the draft is replaced from outside Puck (load/restore) so Puck remounts with it
  const [rev, setRev] = useState(0)

  const pageQuery = useQuery<PageDetail | null>(['page', param], () => apiRequest(base, { token }), { initialData: null })
  const productsQuery = useQuery<Product[]>(['products', store.slug], () => apiRequest(`/stores/${store.slug}/products`, { token }), {
    initialData: [],
  })
  const collectionsQuery = useQuery<Collection[]>(['collections', store.slug], () => apiRequest(`/stores/${store.slug}/collections`), {
    initialData: [],
  })

  const config = useMemo(
    () =>
      builderConfig({
        products: productsQuery.data.filter((p) => p.status === 'ACTIVE' && p.variants.length > 0),
        collections: collectionsQuery.data,
        money: (amount) => formatMoney(amount, store.currency),
      }, store.theme?.accent),
    [productsQuery.data, collectionsQuery.data, store.currency, store.theme?.accent],
  )

  const onPage = (page: PageDetail, message: string) => {
    pageQuery.setData(page)
    setDirty(false)
    notify(message)
  }
  const saveMutation = useMutation<Data, PageDetail>(
    (data) => apiRequest(`${base}/draft`, { method: 'PUT', token, body: JSON.stringify({ data }) }),
    { onSuccess: (page) => onPage(page, t('Draft saved')), onError: notify },
  )
  // publish = save the current editor state, then snapshot it
  const publishMutation = useMutation<Data, PageDetail>(
    async (data) => {
      await apiRequest(`${base}/draft`, { method: 'PUT', token, body: JSON.stringify({ data }) })
      return apiRequest(`${base}/publish`, { method: 'POST', token })
    },
    { onSuccess: (page) => onPage(page, t('Published version {version}', { version: page.publishedVersion?.version ?? '' })), onError: notify },
  )
  const restoreMutation = useMutation<string, PageDetail>(
    (versionId) => apiRequest(`${base}/versions/${versionId}/restore`, { method: 'POST', token }),
    {
      onSuccess: (page) => {
        onPage(page, t('Version restored into the draft. Publish to make it live.'))
        setRev((r) => r + 1)
      },
      onError: notify,
    },
  )

  const page = pageQuery.data
  if (pageQuery.error) return <div className="notice">{pageQuery.error}</div>
  if (!page) return <div className="empty">{t('Loading editor...')}</div>

  const busy = saveMutation.isPending || publishMutation.isPending || restoreMutation.isPending

  return (
    <div className="builder-screen">
      <Puck
        key={`${page.id}-${rev}`}
        config={config}
        data={page.draft as Data}
        headerTitle={page.title}
        headerPath={page.slug === 'home' ? '/' : `/pages/${page.slug}`}
        viewports={VIEWPORTS}
        dictionary={puckDictionary}
        height="100%"
        onChange={() => setDirty(true)}
        overrides={{
          fields: ({ children }) => (
            <>
              <AiSectionPanel slug={store.slug} token={token} notify={notify} />
              {children}
            </>
          ),
        }}
        renderHeaderActions={({ state }) => (
          <div className="builder-actions">
            <a className="builder-exit" href="#/pages">
              {t('← Exit')}
            </a>
            <span className={page.publishedVersion ? 'badge success' : 'badge'}>
              {page.publishedVersion ? t('Live v{version}', { version: page.publishedVersion.version }) : t('Not published')}
            </span>
            {dirty ? <span className="badge">{t('Unsaved changes')}</span> : null}
            <select
              aria-label={t('Version history')}
              value=""
              disabled={busy || page.versions.length === 0}
              onChange={(e) => {
                const v = page.versions.find((x) => x.id === e.target.value)
                if (v && (!dirty || confirm(t('Discard unsaved changes and restore this version?')))) {
                  restoreMutation.mutate(v.id).catch(() => undefined)
                }
              }}
            >
              <option value="">{t('History ({count})', { count: page.versions.length })}</option>
              {page.versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version} · {formatDate(v.createdAt)}
                </option>
              ))}
            </select>
            <button type="button" className="secondary" disabled={busy} onClick={() => saveMutation.mutate(state.data).catch(() => undefined)}>
              {t('Save draft')}
            </button>
            <button type="button" disabled={busy} onClick={() => publishMutation.mutate(state.data).catch(() => undefined)}>
              {t('Publish')}
            </button>
          </div>
        )}
      />
    </div>
  )
}

// Platform admin designs a template with the same editor; no store, so product/collection sections preview empty.
export function TemplateEditorPage({ token, notify, id }: { token: string; notify: (message: string) => void; id: string }) {
  const base = `/platform/templates/${id}`
  const [dirty, setDirty] = useState(false)
  const query = useQuery<TemplateDetail | null>(['template', id], () => apiRequest(base, { token }), { initialData: null })
  const config = useMemo(() => builderConfig({ products: [], collections: [], money: (amount) => formatMoney(amount, 'VND') }), [])
  const saveMutation = useMutation<{ data?: Data; published?: boolean }, TemplateDetail>(
    (input) => apiRequest(base, { method: 'PUT', token, body: JSON.stringify(input) }),
    {
      onSuccess: (saved, input) => {
        query.setData((current) => (current ? { ...current, ...saved, data: input.data ?? current.data } : current))
        setDirty(false)
        notify(input.published === undefined ? t('Template saved') : input.published ? t('Template published') : t('Template hidden'))
      },
      onError: notify,
    },
  )

  const tpl = query.data
  if (query.error) return <div className="notice">{query.error}</div>
  if (!tpl) return <div className="empty">{t('Loading editor...')}</div>

  return (
    <div className="builder-screen">
      <Puck
        config={config}
        data={tpl.data as Data}
        headerTitle={tpl.name}
        headerPath="template"
        viewports={VIEWPORTS}
        dictionary={puckDictionary}
        height="100%"
        onChange={() => setDirty(true)}
        renderHeaderActions={({ state }) => (
          <div className="builder-actions">
            <a className="builder-exit" href="#/platform/templates">
              {t('← Exit')}
            </a>
            <span className={tpl.published ? 'badge success' : 'badge'}>{tpl.published ? t('Published') : t('Hidden')}</span>
            {dirty ? <span className="badge">{t('Unsaved changes')}</span> : null}
            <button type="button" className="secondary" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate({ data: state.data }).catch(() => undefined)}>
              {t('Save')}
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate({ data: state.data, published: !tpl.published }).catch(() => undefined)}
            >
              {tpl.published ? t('Save & hide') : t('Save & publish')}
            </button>
          </div>
        )}
      />
    </div>
  )
}
