import { useState } from 'react'
import { API_URL } from '../lib/api'
import { t } from '../lib/i18n'

// Link to paste on Facebook / Zalo: the backend share page carries the preview tags (title, image), then opens
// the store page. A storefront link has none: those crawlers don't run JavaScript.
// path: 'mua-sen' (a page), 'products/<id>', 'collections/<slug>'
export const shareUrl = (shop: string, path: string) => `${API_URL}/stores/${shop}/site/${path}/share`

export function ShareLink({ shop, path, note }: { shop: string; path: string; note: string }) {
  const url = shareUrl(shop, path)
  const [copied, setCopied] = useState(false)
  return (
    <div className="share-link">
      <small>{t('Share link for Facebook, Zalo')}</small>
      <div>
        <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label={t('Share link for Facebook, Zalo')} />
        <button type="button" className="secondary" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => undefined)}>
          {copied ? t('Copied') : t('Copy')}
        </button>
      </div>
      <small className="muted">{note}</small>
    </div>
  )
}
