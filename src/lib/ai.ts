import { apiError, apiRequest } from './api'
import { t } from './i18n'
import type { AiJob } from './types'

// Queue an AI job (POST /ai/pages) and wait for it: the model answers in seconds to a minute.
export async function runAiJob<T = unknown>(slug: string, token: string, body: Record<string, unknown>): Promise<T> {
  const job = await apiRequest<AiJob>(`/stores/${slug}/ai/pages`, { method: 'POST', token, body: JSON.stringify(body) })
  for (let i = 0; i < 150; i++) {
    await new Promise((r) => setTimeout(r, i < 5 ? 1000 : 2000))
    const done = await apiRequest<AiJob>(`/stores/${slug}/ai/pages/${job.id}`, { token })
    if (done.status === 'FAILED') throw new Error(done.error ? apiError(done.error) : t('AI generation failed'))
    if (done.status === 'SUCCEEDED') return done.result as T
  }
  throw new Error(t('The AI is taking too long. Try again later.'))
}

export type RewriteAction = 'shorter' | 'formal' | 'warm' | 'english' | 'personalize' | 'seo' | 'follow'

// Quick rewrite of a block's texts (ai-service /rewrite on the base model, a few seconds): only the keys sent come back
export async function rewriteFields(slug: string, token: string, action: RewriteAction, fields: Record<string, string>, context = '') {
  const result = await runAiJob<{ fields?: Record<string, unknown> }>(slug, token, { brief: action, section: 'Rewrite', input: { action, fields, context: context.slice(0, 1500) } })
  const out = Object.fromEntries(Object.entries(result?.fields ?? {}).filter(([k, v]) => k in fields && typeof v === 'string')) as Record<string, string>
  // the small model sometimes hands the texts back as they were: say so instead of "Fixed"
  if (Object.keys(out).length && Object.entries(out).every(([k, v]) => v.trim() === (fields[k] ?? '').trim())) throw new Error(t('The AI left the text as it was. Try again or pick another option.'))
  return out
}

// the texts of a block an AI may rewrite: plain text / textarea fields, not links, image URLs or dates
const NOT_COPY = /url|link|href|endsAt|^id$|color|alt$/i
export function copyFields(props: Record<string, unknown>, fields: Record<string, { type?: string }> | undefined) {
  return Object.fromEntries(
    Object.entries(props)
      .filter(([k, v]) => typeof v === 'string' && v.trim() && !NOT_COPY.test(k) && ['text', 'textarea'].includes(fields?.[k]?.type ?? ''))
      .slice(0, 8),
  ) as Record<string, string>
}
