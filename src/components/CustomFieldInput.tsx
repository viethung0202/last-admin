import { apiRequest, useQuery } from '../lib/api'
import { t } from '../lib/i18n'
import { UploadButton } from '../lib/upload'
import type { MetafieldDefinition, MetaobjectDefinition } from '../lib/types'

type Value = string | number | boolean | null | undefined

// One input for a custom field (product metafield or metaobject entry), by its type.
export function CustomFieldInput({ field, value, onChange, slug, token, notify }: {
  field: Pick<MetafieldDefinition, 'key' | 'name' | 'type'> & { refType?: string | null }
  value: Value
  onChange: (value: string | boolean) => void
  slug: string
  token: string
  notify: (message: string) => void
}) {
  if (field.type === 'BOOLEAN') {
    return (
      <label className="check-row">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        <span>{field.name}</span>
      </label>
    )
  }
  const text = value === undefined || value === null ? '' : String(value)
  if (field.type === 'METAOBJECT') return <EntrySelect {...{ field, text, onChange, slug, token }} />
  if (field.type === 'IMAGE') {
    return (
      <label>
        {field.name}
        <span className="inline-form">
          <input value={text} placeholder="https://..." onChange={(e) => onChange(e.target.value)} />
          <UploadButton slug={slug} token={token} onUploaded={onChange} onError={notify} />
        </span>
      </label>
    )
  }
  return (
    <label>
      {field.name}
      <input
        type={field.type === 'NUMBER' ? 'number' : field.type === 'DATE' ? 'date' : 'text'}
        step="any"
        value={text}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

// METAOBJECT field: pick one entry of the referenced metaobject type
function EntrySelect({ field, text, onChange, slug, token }: { field: { name: string; refType?: string | null }; text: string; onChange: (v: string) => void; slug: string; token: string }) {
  const list = useQuery<MetaobjectDefinition[]>(['metaobjects', slug], () => apiRequest(`/stores/${slug}/metaobjects`, { token }), { initialData: [] })
  const def = list.data.find((m) => m.type === field.refType)
  const title = def?.fields.find((f) => f.type === 'TEXT')
  return (
    <label>
      {field.name}
      <select value={text} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('— none —')}</option>
        {def?.entries.map((e) => (
          <option key={e.id} value={e.id}>
            {String((title && e.values[title.key]) ?? Object.values(e.values)[0] ?? e.id)}
          </option>
        ))}
      </select>
    </label>
  )
}
