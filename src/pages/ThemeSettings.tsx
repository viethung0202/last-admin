import { useState } from 'react'
import { apiRequest, useMutation, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import { UploadButton } from '../lib/upload'
import type { Collection, PageProps, Store, Theme } from '../lib/types'
import { PALETTES } from '../builder/sections'

type Footer = NonNullable<Theme['footer']>
const FOOTER_FIELDS: Array<[keyof Footer, string, string]> = [
  ['phone', 'Phone', '0901 234 567'],
  ['email', 'Email', 'hello@yourbrand.com'],
  ['address', 'Address', ''],
  ['facebook', 'Facebook link', 'https://facebook.com/...'],
  ['instagram', 'Instagram link', 'https://instagram.com/...'],
  ['tiktok', 'TikTok link', 'https://tiktok.com/@...'],
]

// Shopify-style "Theme settings": storefront header, footer and store-wide colours, saved in Store.theme.
export function ThemeSettings({ store, token, notify, onStoreUpdated }: PageProps & { onStoreUpdated: (store: Store) => void }) {
  const [theme, setTheme] = useState<Theme>(store.theme ?? {})
  const set = <K extends keyof Theme>(key: K, value: Theme[K]) => setTheme((cur) => ({ ...cur, [key]: value }))
  const setFooter = (key: keyof Footer, value: string) => setTheme((cur) => ({ ...cur, footer: { ...cur.footer, [key]: value } }))
  const collections = useQuery<Collection[]>(['collections', store.slug], () => apiRequest(`/stores/${store.slug}/collections`), { initialData: [] })
  const menu = theme.menu ?? collections.data.map((c) => c.slug)

  const save = useMutation<Theme, Omit<Store, 'role'>>((input) => apiRequest(`/stores/${store.slug}`, { method: 'PATCH', token, body: JSON.stringify({ theme: input }) }), {
    onSuccess: (saved) => {
      onStoreUpdated({ ...saved, role: store.role })
      setTheme(saved.theme ?? {})
      notify(t('Theme settings saved'))
    },
    onError: notify,
  })

  return (
    <form
      className="panel form-grid"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(theme).catch(() => undefined)
      }}
    >
      <h3>{t('Theme settings')}</h3>
      <p className="muted">{t('Header, footer and colours shared by every page of your online store.')}</p>
      <p className="muted">{t('For a custom layout, build the header and footer with drag and drop: Pages → Customize header / footer.')}</p>
      <div className="two-col">
        <label>
          {t('Logo image URL')}
          <span className="inline-form">
            <input value={theme.logoUrl ?? ''} onChange={(e) => set('logoUrl', e.target.value)} placeholder="https://..." />
            <UploadButton slug={store.slug} token={token} onUploaded={(url) => set('logoUrl', url)} onError={notify} />
          </span>
        </label>
        <label>
          {t('Announcement bar')}
          <input value={theme.announcement ?? ''} onChange={(e) => set('announcement', e.target.value)} placeholder={t('e.g. Free shipping on orders over 500k')} />
        </label>
        <label>
          {t('Storefront language')}
          <select value={theme.language ?? 'vi'} onChange={(e) => set('language', e.target.value === 'en' ? 'en' : undefined)}>
            <option value="vi">Tiếng Việt</option>
            <option value="en">English</option>
          </select>
        </label>
        <label>
          {t('Header & footer colours')}
          <select value={theme.palette ?? ''} onChange={(e) => set('palette', e.target.value || undefined)}>
            <option value="">{t('Same as home page')}</option>
            {PALETTES.map((p) => (
              <option key={p} value={p}>
                {t(p[0].toUpperCase() + p.slice(1))}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('Accent colour (buttons, highlights)')}
          <span className="inline-form">
            <input type="color" value={theme.accent ?? '#334fb4'} onChange={(e) => set('accent', e.target.value)} aria-label={t('Accent colour')} />
            <button type="button" className="secondary" disabled={!theme.accent} onClick={() => set('accent', undefined)}>
              {theme.accent ? t('Use palette colour') : t('Palette colour in use')}
            </button>
          </span>
        </label>
      </div>
      <h3 className="card-title">{t('Menu')}</h3>
      <div className="check-list">
        {collections.data.map((c) => (
          <label className="check-row" key={c.id}>
            <input
              type="checkbox"
              checked={menu.includes(c.slug)}
              onChange={(e) => set('menu', e.target.checked ? [...menu, c.slug] : menu.filter((slug) => slug !== c.slug))}
            />
            <span>{c.name}</span>
          </label>
        ))}
        {collections.data.length === 0 ? <span className="muted">{t('No collections yet.')}</span> : null}
      </div>
      <h3 className="card-title">{t('Footer')}</h3>
      <label>
        {t('About your store')}
        <textarea rows={2} value={theme.footer?.about ?? ''} onChange={(e) => setFooter('about', e.target.value)} />
      </label>
      <div className="two-col">
        {FOOTER_FIELDS.map(([key, label, placeholder]) => (
          <label key={key}>
            {t(label)}
            <input value={theme.footer?.[key] ?? ''} onChange={(e) => setFooter(key, e.target.value)} placeholder={placeholder} />
          </label>
        ))}
      </div>
      <div className="actions">
        <button type="submit" disabled={save.isPending || store.role !== 'OWNER'}>
          {t('Save')}
        </button>
      </div>
    </form>
  )
}
