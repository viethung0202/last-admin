import { useState } from 'react'
import type { KeyboardEvent } from 'react'
import { t } from '../lib/i18n'

export type Row = {
  id?: string
  sku: string
  price: string
  compareAtPrice: string
  stock: string
  optionValues: Record<string, string>
}
export type Option = { name: string; values: string[] }

export const blankRow = (): Row => ({
  sku: '',
  price: '',
  compareAtPrice: '',
  stock: '0',
  optionValues: {},
})

// One variant per combination of option values. Rows whose combination survives keep their
// id/price/stock; new combinations start from the first row's price.
export function rebuildVariants(options: Option[], old: Row[]): Row[] {
  const usable = options.filter((o) => o.name.trim() && o.values.length > 0)
  if (usable.length === 0) return [old[0] ?? blankRow()].map((r) => ({ ...r, optionValues: {} }))
  let combos: Array<Record<string, string>> = [{}]
  for (const option of usable) {
    combos = combos.flatMap((c) => option.values.map((value) => ({ ...c, [option.name]: value })))
  }
  const key = (c: Record<string, string>) => JSON.stringify(usable.map((o) => c[o.name]))
  const byKey = new Map(old.map((r) => [key(r.optionValues), r]))
  // a product getting its first option: its one variant (id, price, stock) becomes the first combination
  const single = old.length === 1 && Object.keys(old[0].optionValues).length === 0 ? old[0] : undefined
  return combos.map((combo, i) => {
    const found = byKey.get(key(combo)) ?? (i === 0 ? single : undefined)
    return found ? { ...found, optionValues: combo } : { ...blankRow(), price: old[0]?.price ?? '', optionValues: combo }
  })
}

// Options (Size, Color… up to 3) and the variant table they produce; used by the product page and the
// page builder's quick product dialog.
export function VariantsEditor({
  options,
  variants,
  onChange,
  sku = false,
}: {
  options: Option[]
  variants: Row[]
  onChange: (options: Option[], variants: Row[]) => void
  sku?: boolean
}) {
  const [valueDraft, setValueDraft] = useState<string[]>([])
  const setOptions = (next: Option[]) => onChange(next, rebuildVariants(next, variants))
  const setRow = (index: number, patch: Partial<Row>) =>
    onChange(
      options,
      variants.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    )

  function addValue(index: number) {
    const value = (valueDraft[index] ?? '').trim()
    if (!value || options[index].values.includes(value)) return
    setOptions(options.map((o, i) => (i === index ? { ...o, values: [...o.values, value] } : o)))
    setValueDraft((d) => d.map((v, i) => (i === index ? '' : v)))
  }
  function onValueKey(event: KeyboardEvent, index: number) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      addValue(index)
    }
  }

  return (
    <>
      {options.map((option, index) => (
        <div className="option-card" key={index}>
          <div className="inline-form">
            <input
              value={option.name}
              placeholder={t('Option name (Size, Color…)')}
              aria-label={t('Option name')}
              onChange={(e) => setOptions(options.map((o, i) => (i === index ? { ...o, name: e.target.value } : o)))}
            />
            <button type="button" className="danger" onClick={() => setOptions(options.filter((_, i) => i !== index))}>
              {t('Remove')}
            </button>
          </div>
          <div className="chips">
            {option.values.map((value) => (
              <span className="chip" key={value}>
                {value}
                <button
                  type="button"
                  aria-label={t('Remove {value}', { value })}
                  onClick={() =>
                    setOptions(
                      options.map((o, i) =>
                        i === index
                          ? {
                              ...o,
                              values: o.values.filter((v) => v !== value),
                            }
                          : o,
                      ),
                    )
                  }
                >
                  ×
                </button>
              </span>
            ))}
            <input
              className="chip-input"
              value={valueDraft[index] ?? ''}
              placeholder={t('Add value, press Enter')}
              aria-label={t('Option value')}
              onChange={(e) => setValueDraft((d) => Object.assign([...d], { [index]: e.target.value }))}
              onKeyDown={(e) => onValueKey(e, index)}
              onBlur={() => addValue(index)}
            />
          </div>
        </div>
      ))}
      {options.length < 3 ? (
        <button
          type="button"
          className="secondary fit"
          onClick={() => {
            // the single "Default" row has no option values; the first real option rebuilds it
            setOptions([...options, { name: '', values: [] }])
          }}
        >
          + {t('Add option')}
        </button>
      ) : null}
      {options.length > 0 ? (
        <table className="data-table">
          <thead>
            <tr>
              <th>{t('Variant')}</th>
              <th>{t('Price')}</th>
              <th>{t('Compare-at')}</th>
              <th>{t('Quantity')}</th>
              {sku ? <th>SKU</th> : null}
            </tr>
          </thead>
          <tbody>
            {variants.map((row, index) => (
              <tr key={Object.values(row.optionValues).join('/') || index}>
                <td>{options.map((o) => row.optionValues[o.name]).join(' / ') || t('Default')}</td>
                <td>
                  <input
                    inputMode="decimal"
                    value={row.price}
                    aria-label={t('Variant price')}
                    onChange={(e) => setRow(index, { price: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    inputMode="decimal"
                    value={row.compareAtPrice}
                    aria-label={t('Variant compare-at price')}
                    onChange={(e) => setRow(index, { compareAtPrice: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    inputMode="numeric"
                    value={row.stock}
                    aria-label={t('Variant quantity')}
                    onChange={(e) => setRow(index, { stock: e.target.value })}
                  />
                </td>
                {sku ? (
                  <td>
                    <input value={row.sku} aria-label={t('Variant SKU')} onChange={(e) => setRow(index, { sku: e.target.value })} />
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <span className="muted">{t('Add options like size or color to create variants with their own price and stock.')}</span>
      )}
    </>
  )
}
