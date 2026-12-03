import { vi } from './vi'

export type Lang = 'en' | 'vi'
export const LANGS: Array<{ value: Lang; label: string }> = [
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'en', label: 'English' },
]

const KEY = 'hula.admin.lang'
function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'en' || saved === 'vi') return saved
  } catch {
    // storage blocked: fall through to the browser language
  }
  return navigator.language.toLowerCase().startsWith('vi') ? 'vi' : 'en'
}

// read once per load; switching reloads the app, so no context/re-render plumbing is needed
export const lang: Lang = initialLang()
export const locale = lang === 'vi' ? 'vi-VN' : 'en-US'

// ponytail: per-browser setting (like a display preference); move to the User row if it must follow the account
export function setLang(next: Lang) {
  try {
    localStorage.setItem(KEY, next)
  } catch {
    return
  }
  location.reload()
}

// English text is the key: t('Save'), t('{count} orders', { count }). Missing translation -> English.
// Same English word, different meaning: add a context after '|', e.g. t('Active|discount'); English shows 'Active'.
export function t(text: string, vars?: Record<string, string | number>) {
  let out = (lang === 'vi' && vi[text]) || text.split('|')[0]
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v))
  return out
}
