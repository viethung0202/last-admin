import { useRef, useState } from 'react'
import { apiRequest } from './api'
import { t } from './i18n'

const MAX_BYTES = 10 * 1024 * 1024 // Cloudinary free plan limit per image

// Signed upload: the backend signs, the browser posts the file straight to Cloudinary.
export async function uploadImage(slug: string, token: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(t('Choose an image file'))
  if (file.size > MAX_BYTES) throw new Error(t('Image is larger than 10 MB'))
  const { url, fields } = await apiRequest<{ url: string; fields: Record<string, string | number> }>(`/stores/${slug}/uploads/sign`, { method: 'POST', token })
  const form = new FormData()
  Object.entries(fields).forEach(([k, v]) => form.append(k, String(v)))
  form.append('file', file)
  const res = await fetch(url, { method: 'POST', body: form })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.secure_url) throw new Error(data?.error?.message ?? t('Upload failed'))
  return data.secure_url as string
}

// "Upload" button next to an image URL input; calls onUploaded with the hosted URL.
export function UploadButton({ slug, token, onUploaded, onError }: { slug: string; token: string; onUploaded: (url: string) => void; onError: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          setBusy(true)
          try {
            onUploaded(await uploadImage(slug, token, file))
          } catch (err) {
            onError(err instanceof Error ? err.message : t('Upload failed'))
          } finally {
            setBusy(false)
          }
        }}
      />
      <button type="button" className="secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? t('Uploading…') : t('Upload')}
      </button>
    </>
  )
}
