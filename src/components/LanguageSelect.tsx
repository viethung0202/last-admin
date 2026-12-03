import { LANGS, lang, setLang, t } from '../lib/i18n'

// per-browser display language; switching reloads the app (see lib/i18n.ts)
export function LanguageSelect() {
  return (
    <label className="language-select">
      {t('Language')}
      <select value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
        {LANGS.map((l) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  )
}
