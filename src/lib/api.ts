import { useEffect, useState } from 'react'
import { lang, t } from './i18n'
import { ERROR_PATTERNS } from './vi/errors'

export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

type QueryOptions<T> = {
  enabled?: boolean
  initialData: T
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, headers, ...fetchOptions } = options
  const response = await fetch(`${API_URL}${path}`, {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(apiError(data?.message))
  }
  return data as T
}

// the backend answers in English; translate here once so every notice and toast is Vietnamese
export function apiError(message: unknown) {
  const text = Array.isArray(message) ? message.join('; ') : String(message || 'Request failed')
  if (lang !== 'vi') return text
  for (const [re, vi] of ERROR_PATTERNS) if (re.test(text)) return text.replace(re, vi as string)
  return t(text)
}

export function useQuery<T>(
  queryKey: unknown[],
  queryFn: () => Promise<T>,
  options: QueryOptions<T>,
) {
  const [data, setData] = useState<T>(options.initialData)
  const [error, setError] = useState('')
  const enabled = options.enabled ?? true
  // true before the first fetch too, so pages don't flash "0 products" / "No products yet" while loading
  const [isLoading, setIsLoading] = useState(enabled)

  async function refetch() {
    if (!enabled) {
      return
    }
    setIsLoading(true)
    setError('')
    try {
      setData(await queryFn())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Request failed')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    refetch()
  }, queryKey)

  return { data, error, isLoading, refetch, setData }
}

export function useMutation<TInput, TOutput>(
  mutationFn: (input: TInput) => Promise<TOutput>,
  options: {
    onSuccess?: (data: TOutput, input: TInput) => void | Promise<void>
    onError?: (message: string) => void
  } = {},
) {
  const [isPending, setIsPending] = useState(false)

  async function mutate(input: TInput) {
    setIsPending(true)
    try {
      const data = await mutationFn(input)
      await options.onSuccess?.(data, input)
      return data
    } catch (caught) {
      options.onError?.(caught instanceof Error ? caught.message : 'Request failed')
      throw caught
    } finally {
      setIsPending(false)
    }
  }

  return { mutate, isPending }
}
