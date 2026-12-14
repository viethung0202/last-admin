import { useEffect, useMemo, useRef, useState } from 'react'
import { apiRequest, useQuery } from '../lib/api'
import { formatMoney } from '../lib/format'
import { t } from '../lib/i18n'
import type { AiJob } from '../lib/types'
import { createSections, renderPage } from './sections'
import type { PageData, SectionCollection, SectionProduct } from './sections'

// The page while the AI writes it: the backend stores {partial: true, content} in the job each time the model
// finishes one more section (ai-service /generate stream), so polling the job shows the page growing block by block.
export function AiLivePreview({ shop, token, jobId, currency, onUse, onUseNew }: { shop: string; token: string; jobId: string; currency: string; onUse: (job: AiJob) => void; onUseNew: (job: AiJob) => void }) {
  const [job, setJob] = useState<AiJob | null>(null)
  const [seconds, setSeconds] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const products = useQuery<SectionProduct[]>(['products', shop], () => apiRequest(`/stores/${shop}/products`, { token }), { initialData: [] })
  const collections = useQuery<SectionCollection[]>(['collections', shop], () => apiRequest(`/stores/${shop}/collections`), { initialData: [] })
  const sections = useMemo(
    () => createSections({ products: products.data, collections: collections.data, money: (amount) => formatMoney(amount, currency), shop }),
    [products.data, collections.data, currency, shop],
  )

  const done = job?.status === 'SUCCEEDED' || job?.status === 'FAILED'
  useEffect(() => {
    let stop = false
    const started = Date.now()
    const tick = async () => {
      try {
        const next = await apiRequest<AiJob>(`/stores/${shop}/ai/pages/${jobId}`, { token })
        if (stop) return
        setJob(next)
        setSeconds(Math.round((Date.now() - started) / 1000))
        if (next.status === 'PENDING' || next.status === 'RUNNING') window.setTimeout(tick, 1500)
      } catch {
        if (!stop) window.setTimeout(tick, 3000)
      }
    }
    void tick()
    return () => {
      stop = true
    }
  }, [shop, token, jobId])

  const page = (job?.result ?? null) as (PageData & { partial?: boolean }) | null
  const count = page?.content?.length ?? 0
  // follow the newest block
  useEffect(() => {
    if (!done) box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' })
  }, [count, done])

  return (
    <div className="ai-live">
      <div className="ai-live-head">
        {job?.status === 'FAILED' ? (
          <span className="badge critical">{t('Failed')}</span>
        ) : done ? (
          <>
            <span className="badge success">{t('Done: {count} blocks', { count })}</span>
            <button type="button" onClick={() => job && onUse(job)}>
              {t('Use as home page')}
            </button>
            <button type="button" className="secondary" onClick={() => job && onUseNew(job)}>
              {t('Use as new page')}
            </button>
          </>
        ) : (
          <span className="ai-live-status">
            <span className="ai-live-dot" aria-hidden />
            {count ? t('AI is writing block {n}… ({s} s)', { n: count + 1, s: seconds }) : t('AI is reading your brief… ({s} s)', { s: seconds })}
          </span>
        )}
      </div>
      <div className="ai-live-frame" ref={box}>
        {count ? renderPage({ root: { props: page?.root?.props ?? {} }, content: page!.content }, sections) : <div className="ai-live-empty" />}
      </div>
    </div>
  )
}
