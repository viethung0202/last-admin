import { locale } from './i18n'

export function formatMoney(amount: number | string, currency = 'VND') {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    // VND defaults to 0 decimals; keep stored cents visible instead of rounding them away
    maximumFractionDigits: 2,
  }).format(
    Number(amount),
  )
}

export function formatDate(value: string) {
  return new Date(value).toLocaleString(locale)
}

export function readStorage<T>(key: string): T | null {
  try {
    const saved = localStorage.getItem(key)
    return saved ? JSON.parse(saved) : null
  } catch {
    return null
  }
}


// storefront address of a store; dev serves it on :5175 (set VITE_STOREFRONT_URL_TEMPLATE=https://{host} when deployed)
const STOREFRONT = (import.meta.env.VITE_STOREFRONT_URL_TEMPLATE as string | undefined) ?? 'http://{host}:5175'
export function storefrontUrl(store: { slug: string; domains: Array<{ hostname: string; isPrimary: boolean }> }, path = '') {
  const host = store.domains.find((d) => d.isPrimary)?.hostname ?? store.slug
  return STOREFRONT.replace('{host}', host) + (path ? `/#/${path}` : '')
}
