import { useCallback, useEffect, useRef, useState } from 'react'

// Answers we already have, by key. Coming back to a page shows the last
// answer at once, and a fresh one replaces it when it arrives.
const cache = new Map<string, unknown>()

// Forget every remembered answer (after an order, stock has changed).
export function clearApiCache() {
  cache.clear()
  onTheWay.clear()
}

// Questions already on the way, by key: two parts of a page that open
// together and need the same answer ask only once.
const onTheWay = new Map<string, Promise<unknown>>()
function askOnce<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = onTheWay.get(key)
  if (running) return running as Promise<T>
  const asked = load()
  onTheWay.set(key, asked)
  const done = () => {
    if (onTheWay.get(key) === asked) onTheWay.delete(key)
  }
  asked.then(done, done)
  return asked
}

// Starts loading an answer before the page asks for it (a product card
// under the pointer), so the next page can often open with its data.
// Errors are ignored: the page loads again itself and shows them.
export function prefetchApi<T>(key: string, load: () => Promise<T>) {
  if (cache.has(key) || onTheWay.has(key)) return
  askOnce(key, load)
    .then((data) => cache.set(key, data))
    .catch(() => {})
}

// reload: start again from "loading" (the Try again button).
// refresh: ask again quietly; the answer on screen stays until the new one
// arrives, and stays if the new one fails (an admin list kept up to date).
type Actions = { reload: () => void; refresh: () => void }
export type ApiState<T> =
  | ({ status: 'loading'; data: undefined; error: undefined } & Actions)
  | ({ status: 'error'; data: undefined; error: Error } & Actions)
  | ({ status: 'ready'; data: T; error: undefined } & Actions)

// Loads data for a component: const products = useApi('featured', getFeatured)
// `key` names the request; when it changes (another slug), it loads again.
export function useApi<T>(key: string, load: () => Promise<T>): ApiState<T> {
  const [result, setResult] = useState<{ key: string; data?: T; error?: Error }>(() => ({
    key,
    data: cache.get(key) as T | undefined,
  }))
  const [attempt, setAttempt] = useState(0)
  // `load` is a new function on every render; keep the latest one in a ref
  // so the effect below runs only when the key (what to load) changes.
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let active = true
    // Try again and refresh (attempt > 0) want a new answer, not one that was
    // asked for before a change was saved.
    const asked = attempt === 0 ? askOnce(key, () => loadRef.current()) : loadRef.current()
    asked.then(
      (data) => {
        cache.set(key, data)
        if (active) setResult({ key, data })
      },
      (error: Error) => {
        if (active) setResult((prev) => (prev.key === key && prev.data !== undefined ? prev : { key, error }))
      },
    )
    return () => {
      active = false
    }
  }, [key, attempt])

  const reload = useCallback(() => {
    setResult({ key })
    setAttempt((n) => n + 1)
  }, [key])
  const refresh = useCallback(() => setAttempt((n) => n + 1), [])

  // While the key is changing, show the remembered answer for the new key, if any.
  const data = result.key === key ? result.data : (cache.get(key) as T | undefined)
  const error = result.key === key ? result.error : undefined
  if (data !== undefined) return { status: 'ready', data, error: undefined, reload, refresh }
  if (error) return { status: 'error', data: undefined, error, reload, refresh }
  return { status: 'loading', data: undefined, error: undefined, reload, refresh }
}
