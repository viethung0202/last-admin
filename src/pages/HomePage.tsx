import { useState } from 'react'
import { apiRequest, useQuery } from '../lib/api'
import { formatDate, storefrontUrl } from '../lib/format'
import type { AiJob, PageProps, PageSummary, Product } from '../lib/types'
import type { InstalledApp } from '../builder/sections'
import { TEMPLATE_SLUGS } from '../builder/sections'
import { t } from '../lib/i18n'


// Admin home: where the store's pages stand, what AI made lately, shortcuts into the page builder.
export function HomePage({ store, token }: PageProps) {
  const s = `/stores/${store.slug}`
  const pages = useQuery<PageSummary[]>(['pages', store.slug], () => apiRequest(`${s}/pages`, { token }), { initialData: [] })
  const products = useQuery<Product[]>(['products', store.slug], () => apiRequest(`${s}/products`, { token }), { initialData: [] })
  const apps = useQuery<InstalledApp[]>(['apps', store.slug], () => apiRequest(`${s}/apps`), { initialData: [] })
  const jobs = useQuery<AiJob[]>(['ai-jobs', store.slug], () => apiRequest(`${s}/ai/pages`, { token }), { initialData: [] })

  const home = pages.data.find((p) => p.slug === 'home')
  const templates = new Set<string>(Object.values(TEMPLATE_SLUGS))
  const live = pages.data.filter((p) => p.publishedVersion).length
  const drafts = pages.data.filter((p) => !p.publishedVersion).length

  // first-run checklist: each step ticks itself off from the store's real data
  const dismissKey = `hula-onboarding-${store.id}`
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(dismissKey) === '1'
    } catch {
      return false
    }
  })
  const steps: [string, string, boolean, string][] = [
    [t('Add your first product'), t('Products show up in product grids and product pages.'), products.data.length > 0, '#/products/new'],
    [t('Generate your home page with AI'), t('Describe the store; AI drafts the page from your blocks.'), jobs.data.length > 0 || !!home, '#/pagelist'],
    [t('Pick colors and menus'), t('Theme sets the header, footer and brand color.'), !!store.theme && Object.keys(store.theme).length > 0, '#/theme'],
    [t('Publish the home page'), t('Shoppers only see published versions.'), !!home?.publishedVersion, home ? `#/pages/${home.id}` : '#/pages'],
    [t('Connect your own domain'), t('Optional: add a domain and verify it with a TXT record.'), store.domains.some((d) => d.verifiedAt && !d.hostname.startsWith(`${store.slug}.`)), '#/settings'],
  ]
  const done = steps.filter((step) => step[2]).length
  const showGuide = !dismissed && done < steps.length && !pages.isLoading && !products.isLoading
  const dismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(dismissKey, '1')
    } catch {
      /* private mode: hidden for this visit only */
    }
  }

  return (
    <section className="page">
      <div className="page-header">
        <h2>{store.name}</h2>
        <a className="btn secondary" href={storefrontUrl(store)} target="_blank" rel="noreferrer">
          {t('View store')} ↗
        </a>
      </div>

      {showGuide ? (
        <div className="panel settings-panel onboarding">
          <div className="page-header">
            <div>
              <p className="eyebrow">{t('Get started')}</p>
              <h2>{t('{done} of {total} steps done', { done, total: steps.length })}</h2>
            </div>
            <button type="button" className="secondary" onClick={dismiss}>
              {t('Hide guide')}
            </button>
          </div>
          <ol className="onboarding-steps">
            {steps.map(([title, hint, ok, href]) => (
              <li key={title} className={ok ? 'done' : ''}>
                <span className="onboarding-check" aria-hidden>{ok ? '✓' : ''}</span>
                <div>
                  <strong>{title}</strong>
                  <small className="muted">{hint}</small>
                </div>
                {ok ? null : (
                  <a className="btn secondary" href={href}>
                    {t('Start')}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      <div className="stats-grid">
        {[
          [t('Pages'), pages.data.filter((p) => !templates.has(p.slug)).length, t('{live} live, {drafts} not published', { live, drafts })],
          [t('Products'), products.data.length, t('{count} active', { count: products.data.filter((p) => p.status === 'ACTIVE').length })],
          [t('Apps'), apps.data.length, t('installed')],
          [t('AI generations'), jobs.data.length, t('this store')],
        ].map(([label, value, hint]) => (
          <div className="panel stat-card" key={String(label)}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>

      <div className="panel settings-panel">
        <p className="eyebrow">{t('Home page')}</p>
        {home ? (
          <>
            <h2>
              {home.publishedVersion ? t('Live v{version}', { version: home.publishedVersion.version }) : t('Not published')}
            </h2>
            <p className="muted">{t('Last edited {date}', { date: formatDate(home.updatedAt) })}</p>
          </>
        ) : (
          <h2>{pages.isLoading ? t('Loading...') : t('No home page yet')}</h2>
        )}
        <div className="row-actions">
          <a className="btn" href={home ? `#/pages/${home.id}` : '#/pages'}>
            {home ? t('Edit home page') : t('Create home page')}
          </a>
          <a className="btn secondary" href="#/pagelist">
            {t('Generate a page with AI')}
          </a>
          <a className="btn secondary" href="#/theme">
            {t('Theme settings')}
          </a>
        </div>
      </div>

      <div className="panel settings-panel">
        <p className="eyebrow">{t('Recent AI generations')}</p>
        {jobs.data.length === 0 ? (
          <p className="muted">{jobs.isLoading ? t('Loading...') : t('No AI generations yet.')}</p>
        ) : (
          <table>
            <tbody>
              {jobs.data.slice(0, 5).map((job) => (
                <tr key={job.id}>
                  <td>{job.brief.slice(0, 90)}</td>
                  <td>
                    <span className={job.status === 'SUCCEEDED' ? 'badge success' : 'badge'}>{t(`${job.status}|job`)}</span>
                  </td>
                  <td className="muted">{formatDate(job.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
