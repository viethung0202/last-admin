// Page score (PageReview.reviewPage) sample-text rule: node scripts/review-check.mjs
// admin in English (node has no saved language): blocks still holding the VIETNAMESE starter text must count as sample
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url, { jsx: true })
const { reviewPage } = await jiti.import('../src/builder/PageReview.tsx')
const config = { components: {
  Hero: { label: 'Hero banner', fields: { title: { type: 'text' }, subtitle: { type: 'text' }, buttonLabel: { type: 'text' } }, defaultProps: { title: 'Welcome to our store', subtitle: 'Discover our latest collection.', buttonLabel: 'Shop all' } },
  FAQ: { label: 'FAQ', fields: { title: { type: 'text' }, items: { type: 'array' } }, defaultProps: { title: 'Frequently asked questions', items: [{ question: 'How long does delivery take?', answer: 'Usually 2 to 4 days in big cities.' }, { question: 'Can I return a product?', answer: 'Yes, within 7 days if it is unused.' }] } },
} }
const vi = (await jiti.import('../src/lib/vi/index.ts')).vi
const tr = (s) => vi[s] ?? s
const faqVi = config.components.FAQ.defaultProps.items.map((r) => ({ question: tr(r.question), answer: tr(r.answer) }))
const page = (hero, faq) => ({ root: { props: {} }, content: [
  { type: 'Hero', props: { id: 'Hero-1', ...hero } }, { type: 'FAQ', props: { id: 'FAQ-1', title: 'Hỏi đáp', items: faq } } ] })
const keys = (d) => reviewPage(d, config, false, false).map((i) => i.key).filter((k) => k.startsWith('sample'))
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) process.exitCode = 1 }
check(JSON.stringify(keys(page({ title: tr('Welcome to our store'), subtitle: 'Cà phê rang mộc', buttonLabel: 'Mua' }, faqVi))) === '["sample:Hero-1","sample:FAQ-1"]', 'Vietnamese sample text and rows are flagged with English defaults')
check(keys(page({ title: 'Welcome to our store', subtitle: 'x', buttonLabel: 'Mua' }, [{ question: 'Q?', answer: 'A' }])).join() === 'sample:Hero-1', 'English sample text still flagged; own FAQ rows not')
check(keys(page({ title: 'Mộc Coffee', subtitle: 'Cà phê rang mộc', buttonLabel: 'Mua' }, [{ question: 'Q?', answer: 'A' }])).length === 0, 'own text: no sample flags')
