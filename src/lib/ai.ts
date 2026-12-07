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
