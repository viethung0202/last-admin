import { lazy, Suspense, useEffect, useState } from 'react'
import { Home, LayoutTemplate, Settings } from 'lucide-react'
import type { FormEvent } from 'react'
import { API_URL, apiRequest, useMutation, useQuery } from './lib/api'
import { readStorage } from './lib/format'
import { t } from './lib/i18n'
import { LanguageSelect } from './components/LanguageSelect'
import type { PageProps, Store, User } from './lib/types'
import { CollectionsPage } from './pages/CollectionsPage'
import { AppsPage } from './pages/AppsPage'
import { HelpPage } from './pages/HelpPage'
import { HomePage } from './pages/HomePage'
import { OpenHomeEditor, PagesPage } from './pages/PagesPage'
import { PlatformPage } from './pages/PlatformPage'
import { ProductEditorPage } from './pages/ProductEditorPage'
import { ProductsPage } from './pages/ProductsPage'
import { SettingsPage } from './pages/SettingsPage'
import { StorePicker } from './pages/StorePicker'
import { ThemeSettings } from './pages/ThemeSettings'
import './App.css'

// Puck is ~500 kB; only load it when the page builder opens
const PageEditorPage = lazy(() => import('./pages/PageEditorPage').then((m) => ({ default: m.PageEditorPage })))
const TemplateEditorPage = lazy(() => import('./pages/PageEditorPage').then((m) => ({ default: m.TemplateEditorPage })))

const NAV = [
  ['home', 'Home', Home],
  ['pages', 'Page Builder', LayoutTemplate],
  ['settings', 'Settings', Settings],
] as const
// sub-tabs of a sidebar menu: Home holds the store's data, Page Builder what pages are built with
const SUBTABS = {
  home: [
    ['home', 'Overview'],
    ['products', 'Products'],
    ['collections', 'Collections'],
  ],
  pages: [
    ['pages', 'Editor'],
    ['pagelist', 'Pages'],
    ['theme', 'Theme'],
    ['apps', 'Apps'],
    ['help', 'Guide'],
  ],
} as const
const GROUPS = Object.entries(SUBTABS) as [string, readonly (readonly [string, string])[]][]
const groupOf = (tab: string) => GROUPS.find(([, tabs]) => tabs.some(([key]) => key === tab))
const TABS: readonly string[] = ['settings', ...GROUPS.flatMap(([, tabs]) => tabs.map(([key]) => key))]

type Tab = (typeof NAV)[number][0] | (typeof SUBTABS)[keyof typeof SUBTABS][number][0] | 'platform'

// The platform admin has its own address, /hula-admin (sign-in + platform pages only); merchants never land there.
const ADMIN_PATH = '/hula-admin'
const onAdminPath = () => location.pathname.replace(/\/+$/, '') === ADMIN_PATH

// #/pages -> {tab:'pages'}, #/products/abc -> {tab:'products', param:'abc'}
// keeps the page on refresh and makes links like href="#/home" work
// #/platform/templates/abc -> {tab:'platform', param:'templates', id:'abc'}
function routeFromHash(): { tab: Tab; param?: string; id?: string } {
  const [tab, param, id] = location.hash.replace(/^#\/?/, '').split('/')
  if (tab === 'platform') return { tab, param, id }
  if (onAdminPath()) return { tab: 'platform', param: 'analytics' }
  return TABS.includes(tab) ? { tab: tab as Tab, param } : { tab: 'home' }
}

// The store is in the path, like Shopify's admin.shopify.com/store/<handle>: /store/moc-coffee#/home.
// The page inside the store stays in the hash, so every href="#/..." link keeps working.
const slugFromPath = () => decodeURIComponent(location.pathname.match(/^\/store\/([^/]+)/)?.[1] ?? '')
function storeUrl(slug: string, hash = '#/home') {
  if (onAdminPath()) return `${ADMIN_PATH}${hash.startsWith('#/platform') ? hash : ''}`
  return slug ? `/store/${encodeURIComponent(slug)}${hash}` : `/${hash.startsWith('#/platform') ? hash : ''}`
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('hula.token') ?? '')
  const [user, setUser] = useState<User | null>(() => readStorage('hula.user'))
  const [storeSlug, setStoreSlug] = useState(() => slugFromPath() || localStorage.getItem('hula.storeSlug') || '')
  const [route, setRoute] = useState(routeFromHash)
  const { tab, param, id } = route
  const [message, setMessage] = useState('')
  // notices fade on their own, or they linger on unrelated pages
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 6000)
    return () => clearTimeout(timer)
  }, [message])

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash())
    // back/forward between stores
    const onPop = () => {
      setStoreSlug(slugFromPath())
      setRoute(routeFromHash())
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onPop)
    }
  }, [])
  // keep the address bar on /store/<slug> (e.g. a store restored from localStorage on "/")
  useEffect(() => {
    if (storeSlug && !onAdminPath() && slugFromPath() !== storeSlug) history.replaceState(null, '', storeUrl(storeSlug, location.hash || '#/home'))
  }, [storeSlug])

  const storesQuery = useQuery<Store[]>(
    ['my-stores', token],
    () => apiRequest('/stores', { token }),
    { enabled: Boolean(token), initialData: [] },
  )
  const store = storesQuery.data.find((item) => item.slug === storeSlug) ?? null
  // admin: true only for emails in PLATFORM_ADMIN_EMAILS; anyone else never sees the Platform link
  const adminQuery = useQuery<boolean>(
    ['platform-access', token],
    () => apiRequest<{ admin: boolean }>('/platform-access', { token }).then((r) => r.admin, () => false),
    { enabled: Boolean(token), initialData: false },
  )
  const isAdmin = Boolean(token) && adminQuery.data
  const onPlatform = isAdmin && tab === 'platform'
  const adminPath = onAdminPath()

  // expired/invalid token -> back to login
  useEffect(() => {
    if (storesQuery.error && /token/i.test(storesQuery.error)) {
      signOut()
    }
  }, [storesQuery.error])

  function selectStore(next: Store | null) {
    setStoreSlug(next?.slug ?? '')
    localStorage.setItem('hula.storeSlug', next?.slug ?? '')
    setMessage('')
    // a different store starts on its Home page
    history.pushState(null, '', storeUrl(next?.slug ?? ''))
    setRoute(routeFromHash())
  }

  function upsertStore(next: Store) {
    storesQuery.setData((current) => [
      ...current.filter((item) => item.id !== next.id),
      next,
    ])
    setStoreSlug(next.slug)
    localStorage.setItem('hula.storeSlug', next.slug)
    if (slugFromPath() !== next.slug) history.replaceState(null, '', storeUrl(next.slug, location.hash || '#/home'))
  }

  // links from the reset-password email and the Google sign-in callback
  const authLink = /^#\/(reset|google)\/([^/]+)$/.exec(location.hash)
  function signIn(data: { user: User; token: string }) {
    setUser(data.user)
    setToken(data.token)
    localStorage.setItem('hula.user', JSON.stringify(data.user))
    localStorage.setItem('hula.token', data.token)
    setMessage(t('Signed in as {email}', { email: data.user.email }))
    if (authLink) location.replace('#/home') // drop the one-time code from the address bar and history
  }

  function signOut() {
    setToken('')
    setUser(null)
    selectStore(null)
    storesQuery.setData([])
    localStorage.removeItem('hula.token')
    localStorage.removeItem('hula.user')
  }

  const pageProps: PageProps | null = store ? { store, token, notify: setMessage, param } : null

  const signedInStore = Boolean(user && token && store) && !onPlatform
  return (
    <div className={signedInStore ? (tab === 'pages' && param ? 'app-shell editing' : 'app-shell') : onPlatform ? 'app-shell bare wide' : 'app-shell bare'}>
      <header className="topbar">
        <a className="brand" href="#/">
          <span className="brand-mark">H</span>
          <span>Hula</span>
        </a>
        <span className="topbar-store">{store ? store.name : ''}</span>
        {user ? (
          <div className="account">
            {isAdmin && !adminPath ? (
              <a className="ghost" href={`${ADMIN_PATH}#/platform/analytics`}>
                {t('Platform')}
              </a>
            ) : null}
            {store && !onPlatform ? (
              <button type="button" className="ghost" onClick={() => selectStore(null)}>
                {t('Switch store')}
              </button>
            ) : null}
            <span className="avatar" title={user.email}>
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <button type="button" className="ghost" onClick={signOut}>
              {t('Sign out')}
            </button>
          </div>
        ) : null}
      </header>

      {signedInStore ? (
        <aside className="sidebar">
          <nav>
            {NAV.map(([key, label, Icon]) => (
              <a
                key={key}
                href={`#/${key}`}
                title={t(label)}
                className={`nav-item${tab === key || groupOf(tab)?.[0] === key ? ' active' : ''}`}
              >
                <Icon size={16} aria-hidden />
                <span>{t(label)}</span>
              </a>
            ))}
          </nav>
          {store ? (
            <div className="store-card">
              <strong>{store.domains.find((d) => d.isPrimary)?.hostname ?? store.slug}</strong>
              <span>{store.role === 'OWNER' ? t('Owner') : t('Staff')}</span>
            </div>
          ) : null}
        </aside>
      ) : null}

      <main className="workspace">
        {message ? (
          <div className="notice" onClick={() => setMessage('')}>
            {t(message)}
          </div>
        ) : null}

        {authLink ? (
          <AuthLink key={authLink[2]} kind={authLink[1] as 'reset' | 'google'} code={authLink[2]} onSignedIn={signIn} />
        ) : !user || !token ? (
          <AuthPanel onSignedIn={signIn} notify={setMessage} loginOnly={adminPath} />
        ) : adminPath && !onPlatform ? (
          adminQuery.isLoading ? (
            <div className="empty">{t('Loading...')}</div>
          ) : (
            <section className="panel auth-panel">
              <h2>{t('Platform admin')}</h2>
              <p className="muted">{t('This account is not a platform admin.')}</p>
              <button type="button" onClick={signOut}>
                {t('Sign out')}
              </button>
            </section>
          )
        ) : onPlatform ? (
          param === 'templates' && id ? (
            <Suspense fallback={<div className="empty">{t('Loading editor...')}</div>}>
              <TemplateEditorPage key={id} id={id} token={token} notify={setMessage} />
            </Suspense>
          ) : (
            <PlatformPage token={token} notify={setMessage} section={param || 'analytics'} />
          )
        ) : !pageProps && storesQuery.isLoading && storesQuery.data.length === 0 ? (
          <div className="empty">{t('Loading...')}</div>
        ) : !pageProps ? (
          <StorePicker
            token={token}
            stores={storesQuery.data}
            onSelect={selectStore}
            onCreated={upsertStore}
            notify={setMessage}
          />
        ) : (
          <div key={pageProps.store.id}>
            {groupOf(tab) && (!param || tab === 'pages') ? (
              <div className="builder-tabs">
                <div className="segmented">
                  {groupOf(tab)![1].map(([key, label]) => (
                    <button key={key} type="button" className={tab === key ? 'selected' : ''} onClick={() => (location.hash = `#/${key}`)}>
                      {t(label)}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {tab === 'home' ? <HomePage {...pageProps} /> : null}
            {tab === 'theme' ? <ThemeSettings {...pageProps} onStoreUpdated={upsertStore} /> : null}
            {tab === 'products' && param ? <ProductEditorPage key={param} {...pageProps} /> : null}
            {tab === 'products' && !param ? <ProductsPage {...pageProps} /> : null}
            {tab === 'pages' && param ? (
              <Suspense fallback={<div className="empty">{t('Loading editor...')}</div>}>
                <PageEditorPage key={param} {...pageProps} />
              </Suspense>
            ) : null}
            {tab === 'pages' && !param ? <OpenHomeEditor {...pageProps} /> : null}
            {tab === 'pagelist' ? <PagesPage {...pageProps} /> : null}
            {tab === 'collections' ? <CollectionsPage {...pageProps} /> : null}
            {tab === 'apps' ? <AppsPage {...pageProps} /> : null}
            {tab === 'help' ? <HelpPage /> : null}
            {tab === 'settings' ? <SettingsPage {...pageProps} onStoreUpdated={upsertStore} /> : null}
          </div>
        )}
      </main>
    </div>
  )
}

function AuthPanel({
  onSignedIn,
  notify,
  loginOnly = false,
}: {
  onSignedIn: (data: { user: User; token: string }) => void
  notify: (message: string) => void
  loginOnly?: boolean // /hula-admin: platform admins are set in the server env, so no sign-up or Google there
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [sent, setSent] = useState(false)
  const google = useQuery<{ enabled: boolean }>(['google'], () => apiRequest('/auth/google/enabled'), { initialData: { enabled: false } })
  const authMutation = useMutation<typeof form, { user: User; token: string }>(
    (input) => apiRequest(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(mode === 'forgot' ? { email: input.email } : input) }),
    { onSuccess: (data) => (mode === 'forgot' ? setSent(true) : onSignedIn(data)), onError: notify },
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    authMutation.mutate(form).catch(() => undefined)
  }

  return (
    <section className="panel auth-panel">
      <div>
        <p className="eyebrow">{loginOnly ? t('Platform admin') : t('Access')}</p>
        <h2>{mode === 'login' ? t('Sign in') : mode === 'forgot' ? t('Reset your password') : t('Create merchant account')}</h2>
      </div>
      <LanguageSelect />
      {loginOnly ? null : <div className="segmented">
        {(['login', 'register'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={mode === value || (mode === 'forgot' && value === 'login') ? 'selected' : ''}
            onClick={() => {
              setMode(value)
              setSent(false)
              setForm({ name: '', email: '', password: '' })
            }}
          >
            {value === 'login' ? t('Login') : t('Register')}
          </button>
        ))}
      </div>}
      <form onSubmit={submit} className="form-grid">
        {mode === 'register' ? (
          <label>
            {t('Name')}
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
        ) : null}
        <label>
          {t('Email')}
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </label>
        {mode === 'forgot' ? null : (
          <label>
            {t('Password')}
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
        )}
        {sent ? <p className="muted">{t('If an account uses this email, we sent it a link to choose a new password. Check your inbox.')}</p> : null}
        <button type="submit" disabled={authMutation.isPending}>
          {authMutation.isPending ? t('Working...') : mode === 'forgot' ? t('Send reset link') : t('Continue')}
        </button>
        {mode === 'login' ? (
          <button type="button" className="text-link" onClick={() => setMode('forgot')}>
            {t('Forgot password?')}
          </button>
        ) : null}
        {mode === 'forgot' ? (
          <button type="button" className="text-link" onClick={() => setMode('login')}>
            {t('Back to sign in')}
          </button>
        ) : null}
      </form>
      {google.data.enabled && mode !== 'forgot' && !loginOnly ? (
        <>
          <div className="auth-divider">{t('or')}</div>
          <a className="google-btn" href={`${API_URL}/auth/google/start`}>
            {t('Continue with Google')}
          </a>
        </>
      ) : null}
    </section>
  )
}

// #/reset/<token> from the email, #/google/<code> back from Google (backend google.controller.ts)
function AuthLink({ kind, code, onSignedIn }: { kind: 'reset' | 'google'; code: string; onSignedIn: (data: { user: User; token: string }) => void }) {
  const [error, setError] = useState(code === 'error' ? t('Google sign-in failed. Try again.') : '')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const exchange = (path: string, body: object) => {
    setBusy(true)
    apiRequest<{ user: User; token: string }>(path, { method: 'POST', body: JSON.stringify(body) })
      .then(onSignedIn, (e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  useEffect(() => {
    if (kind === 'google' && code !== 'error') exchange('/auth/google/exchange', { code })
  }, [kind, code])

  return (
    <section className="panel auth-panel">
      <h2>{kind === 'reset' ? t('Choose a new password') : t('Sign in with Google')}</h2>
      {kind === 'reset' && !error ? (
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault()
            exchange('/auth/reset', { token: code, password })
          }}
        >
          <label>
            {t('New password')}
            <input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? t('Working...') : t('Save password')}
          </button>
        </form>
      ) : null}
      {kind === 'google' && !error ? <p className="muted">{t('Please wait...')}</p> : null}
      {error ? <p className="notice">{t(error)}</p> : null}
      <a href="#/home" onClick={() => location.replace('#/home')}>
        {t('Back to sign in')}
      </a>
    </section>
  )
}

export default App
