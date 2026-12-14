import { useEffect, useRef, useState } from 'react'
import { createUsePuck, useGetPuck } from '@puckeditor/core'
import type { ComponentData, Config, Data } from '@puckeditor/core'
import { runAiJob } from '../lib/ai'
import { t } from '../lib/i18n'

const usePuck = createUsePuck()

// what the AI service answers (ai/service/assist.py): ops on the page as the outline numbered it
export type EditOp =
  | { op: 'add'; type: string; position: number | 'end'; props: Record<string, unknown> }
  | { op: 'remove'; index: number }
  | { op: 'update'; index: number; props: Record<string, unknown> }
  | { op: 'move'; index: number; to: number }
  | { op: 'style'; palette?: string; font?: string }
type Message = { role: 'user' | 'ai'; text: string; before?: Data; undone?: boolean }

const OUTLINE_KEYS = ['title', 'heading', 'subtitle', 'text', 'collection', 'buttonLabel', 'url']
// sent as shown: the assistant understands English and Vietnamese
const SUGGESTIONS = ['Add an FAQ section', 'Add customer testimonials at the end of the page', 'Switch to cool blue colours', 'Remove the announcement bar']

// the page as the model reads it: block types in order and their short texts
export function outline(data: Data) {
  return data.content.map((block) => ({
    type: block.type,
    props: Object.fromEntries(OUTLINE_KEYS.filter((k) => typeof block.props[k] === 'string' && block.props[k]).map((k) => [k, String(block.props[k]).slice(0, 120)])),
  }))
}

type FieldLike = {
  type: string
  options?: Array<{ value: unknown }>
  arrayFields?: Record<string, FieldLike>
  objectFields?: Record<string, FieldLike>
  defaultItemProps?: Record<string, unknown>
}

// keep only props the block declares, with values its field accepts (the model may misspell or invent)
function cleanProps(fields: Record<string, FieldLike>, props: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(props ?? {})) {
    const f = fields[key]
    if (!f) continue
    if ((f.type === 'text' || f.type === 'textarea') && typeof value === 'string') out[key] = value
    else if (f.type === 'number' && Number.isFinite(Number(value))) out[key] = Number(value)
    else if ((f.type === 'select' || f.type === 'radio') && f.options?.some((o) => String(o.value) === String(value))) {
      out[key] = f.options.find((o) => String(o.value) === String(value))!.value
    } else if (f.type === 'array' && Array.isArray(value)) {
      out[key] = value
        .filter((row) => row && typeof row === 'object')
        .slice(0, 12)
        .map((row) => ({ ...f.defaultItemProps, ...cleanProps(f.arrayFields ?? {}, row as Record<string, unknown>) }))
    } else if (f.type === 'object' && value && typeof value === 'object') {
      out[key] = cleanProps(f.objectFields ?? {}, value as Record<string, unknown>)
    }
  }
  return out
}

// Applies the ops to the page. Indexes point at the page the model saw, so they are turned into block ids first.
export function applyOps(data: Data, ops: EditOp[], config: Config): { data: Data; applied: number } {
  const ids = data.content.map((b) => String(b.props.id))
  let content = [...data.content]
  let root = data.root
  let applied = 0
  const at = (id: string) => content.findIndex((b) => String(b.props.id) === id)
  for (const op of ops) {
    if (op.op === 'style') {
      const style = Object.fromEntries((['palette', 'font'] as const).filter((k) => op[k]).map((k) => [k, op[k]]))
      const clean = cleanProps((config.root?.fields ?? {}) as Record<string, FieldLike>, style)
      if (Object.keys(clean).length) {
        root = { ...root, props: { ...root.props, ...clean } }
        applied++
      }
      continue
    }
    if (op.op === 'add') {
      const def = config.components[op.type]
      if (!def) continue
      const block = {
        type: op.type,
        props: { ...def.defaultProps, ...cleanProps(def.fields as Record<string, FieldLike>, op.props), id: `${op.type}-${crypto.randomUUID()}` },
      } as ComponentData
      const before = typeof op.position === 'number' && ids[op.position] ? at(ids[op.position]) : -1
      content = before >= 0 ? [...content.slice(0, before), block, ...content.slice(before)] : [...content, block]
      applied++
      continue
    }
    const index = ids[op.index] ? at(ids[op.index]) : -1
    if (index < 0) continue
    const block = content[index]
    if (op.op === 'remove') {
      content = content.filter((_, i) => i !== index)
    } else if (op.op === 'update') {
      const fields = (config.components[block.type]?.fields ?? {}) as Record<string, FieldLike>
      const clean = cleanProps(fields, op.props)
      // object props (the Style group) merge: "hide on mobile" keeps the block's background
      for (const [key, value] of Object.entries(clean)) {
        if (fields[key]?.type === 'object') clean[key] = { ...(block.props[key] as object), ...(value as object) }
      }
      content = content.map((b, i) => (i === index ? ({ ...b, props: { ...b.props, ...clean } } as ComponentData) : b))
    } else if (op.op === 'move') {
      // "to" is the place in the page as it is after the earlier ops ("remove banner, move story to 1")
      const rest = content.filter((_, i) => i !== index)
      const target = Math.max(0, Math.min(op.to, rest.length))
      content = [...rest.slice(0, target), block, ...rest.slice(target)]
    }
    applied++
  }
  return { data: { ...data, root, content }, applied }
}

// chat history per page, so switching panels keeps the conversation
const histories = new Map<string, Message[]>()

// Left-panel assistant: "add a FAQ", "warmer colours", "remove the banner"... edits the open page live, with undo.
export function AiChatPanel({ pageId, slug, token, config }: { pageId: string; slug: string; token: string; config: Config }) {
  const getPuck = useGetPuck()
  const dispatch = usePuck((s) => s.dispatch)
  const [messages, setMessages] = useState<Message[]>(() => histories.get(pageId) ?? [])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    histories.set(pageId, messages)
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages, pageId])

  async function send(instruction: string) {
    const ask = instruction.trim()
    if (ask.length < 2 || busy) return
    setText('')
    setMessages((m) => [...m, { role: 'user', text: ask }])
    setBusy(true)
    try {
      const answer = await runAiJob<{ reply: string; ops: EditOp[] }>(slug, token, {
        brief: ask.slice(0, 500),
        section: 'PageEdit',
        input: { outline: outline(getPuck().appState.data) },
      })
      // apply to the page as it is now (edits made while the AI was thinking stay)
      const before = getPuck().appState.data
      const { data: next, applied } = applyOps(before, answer.ops ?? [], config)
      if (applied) dispatch({ type: 'setData', data: next })
      setMessages((m) => [...m, { role: 'ai', text: answer.reply || t('Done.'), before: applied ? before : undefined }])
    } catch (e) {
      setMessages((m) => [...m, { role: 'ai', text: e instanceof Error ? e.message : t('AI generation failed') }])
    } finally {
      setBusy(false)
    }
  }

  function undo(index: number) {
    const before = messages[index].before
    if (!before) return
    dispatch({ type: 'setData', data: before })
    setMessages((m) => m.map((msg, i) => (i === index ? { ...msg, undone: true } : msg)))
  }

  return (
    <div className="ai-chat">
      <div className="ai-chat-log">
        {messages.length === 0 ? (
          <div className="ai-chat-empty">
            <p>{t('Tell the AI what to change on this page. It edits the page right away; you can undo.')}</p>
            {SUGGESTIONS.map((s) => t(s)).map((s) => (
              <button key={s} type="button" className="secondary" onClick={() => void send(s)} disabled={busy}>
                {s}
              </button>
            ))}
          </div>
        ) : null}
        {messages.map((m, i) => (
          <div key={i} className={`ai-msg ${m.role}`}>
            <p>{m.text}</p>
            {m.before ? (
              m.undone ? (
                <small className="muted">{t('Undone')}</small>
              ) : (
                <button type="button" className="secondary" onClick={() => undo(i)}>
                  ↶ {t('Undo')}
                </button>
              )
            ) : null}
          </div>
        ))}
        {busy ? <div className="ai-msg ai muted">{t('Thinking…')}</div> : null}
        <div ref={end} />
      </div>
      <form
        className="ai-chat-input"
        onSubmit={(e) => {
          e.preventDefault()
          void send(text)
        }}
      >
        <textarea
          rows={2}
          value={text}
          placeholder={t('e.g. add an FAQ about delivery, warmer colours')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void send(text)
            }
          }}
        />
        <button type="submit" disabled={busy || text.trim().length < 2}>
          {t('Send')}
        </button>
      </form>
    </div>
  )
}
