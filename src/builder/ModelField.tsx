import { t } from '../lib/i18n'
import { UploadButton } from '../lib/upload'
import { ModelViewer, modelSrc } from './sections'

// Product 3D model: link or upload a .glb, with a live preview (the product page shows it with AR, like Shopify)
export function ModelField({ slug, token, value, onChange, notify }: {
  slug: string
  token: string
  value: string
  onChange: (url: string) => void
  notify: (message: string) => void
}) {
  const src = modelSrc(value)
  return (
    <div className="model-field">
      <label>
        {t('3D model (.glb)')}
        <div className="inline-form">
          <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://….glb" />
          <UploadButton slug={slug} token={token} kind="model" onUploaded={onChange} onError={notify} />
          {value ? (
            <button type="button" className="secondary" onClick={() => onChange('')}>
              {t('Remove')}
            </button>
          ) : null}
        </div>
      </label>
      {value && !src ? <small className="error">{t('Use an https link ending in .glb or .gltf')}</small> : null}
      {src ? (
        <div className="model-field-preview">
          <ModelViewer src={src} alt="" interactive />
        </div>
      ) : (
        <small className="muted">{t('Shoppers can turn it and, on a phone, view it in their room (AR).')}</small>
      )}
    </div>
  )
}
