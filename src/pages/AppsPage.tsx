import { apiRequest, useMutation, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import type { PageProps } from '../lib/types'
import type { InstalledApp } from '../builder/sections'

// Shopify-style Apps: install third-party apps from the platform catalog; their blocks then appear
// in the page editor's block list ("<App>: <Block>") and render on the storefront in a sandboxed frame.
export function AppsPage({ store, token, notify }: PageProps) {
  const base = `/stores/${store.slug}/apps`
  const installed = useQuery<InstalledApp[]>(['apps', store.slug], () => apiRequest(base), { initialData: [] })
  const catalog = useQuery<InstalledApp[]>(['app-catalog', store.slug], () => apiRequest(`${base}/catalog`, { token }), { initialData: [] })
  const isOwner = store.role === 'OWNER'
  const toggle = useMutation<{ app: InstalledApp; install: boolean }, InstalledApp[]>(
    ({ app, install }) => apiRequest(`${base}/${app.id}`, { method: install ? 'POST' : 'DELETE', token }),
    {
      onSuccess: (list, { app, install }) => {
        installed.setData(list)
        notify(install ? t('{name} installed: add its blocks in Online Store → Edit page', { name: app.name }) : t('{name} uninstalled', { name: app.name }))
      },
      onError: notify,
    },
  )
  const isInstalled = (id: string) => installed.data.some((a) => a.id === id)

  return (
    <section className="page">
      <div className="page-header">
        <h2>{t('Apps')}</h2>
      </div>
      <p className="muted">{t('Apps from other developers add blocks to your pages. They run in a sandbox: they cannot read your admin session or store data.')}</p>
      {catalog.error ? <div className="notice">{catalog.error}</div> : null}
      <div className="app-grid">
        {catalog.data.map((app) => {
          const on = isInstalled(app.id)
          return (
            <div className="panel app-card" key={app.id}>
              <div className="section-heading">
                <h3>{app.name}</h3>
                {on ? <span className="badge success">{t('Installed')}</span> : null}
              </div>
              <small className="muted">{t('by {developer}', { developer: app.developer })}</small>
              <p>{t(app.description)}</p>
              <small className="muted">{t('Blocks: {list}', { list: app.blocks.map((b) => t(b.name)).join(', ') })}</small>
              <div className="actions">
                <button
                  type="button"
                  className={on ? 'secondary' : ''}
                  disabled={!isOwner || toggle.isPending}
                  onClick={() =>
                    (!on || confirm(t('Uninstall {name}? Its blocks disappear from your pages.', { name: app.name }))) &&
                    toggle.mutate({ app, install: !on }).catch(() => undefined)
                  }
                >
                  {on ? t('Uninstall') : t('Install')}
                </button>
              </div>
            </div>
          )
        })}
        {!catalog.isLoading && catalog.data.length === 0 ? <div className="empty">{t('No apps in the catalog yet.')}</div> : null}
      </div>
    </section>
  )
}
