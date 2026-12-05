import { useState } from 'react'
import { runAiJob } from '../lib/ai'
import { t } from '../lib/i18n'

// "Write with AI" next to a product description: the AI writes 2-3 sentences from the name, collections and price.
export function AiDescribeButton({ slug, token, name, collections, price, hint, onText, notify }: {
  slug: string
  token: string
  name: string
  collections: string[]
  price?: string
  hint?: string
  onText: (text: string) => void
  notify: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  async function run() {
    if (!name.trim()) return notify(t('Enter the product title first.'))
    setBusy(true)
    try {
      const result = await runAiJob<{ text: string }>(slug, token, {
        brief: name.trim().slice(0, 500),
        section: 'ProductDescription',
        input: { collections, price: price || '', hint: hint ?? '' },
      })
      onText(result.text)
    } catch (e) {
      notify(e instanceof Error ? e.message : t('AI generation failed'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className="secondary ai-inline" disabled={busy} onClick={() => void run()}>
      {busy ? t('Writing…') : `✨ ${t('Write with AI')}`}
    </button>
  )
}
