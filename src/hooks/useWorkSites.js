import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

const CACHE_KEY = 'younici.work.sites'
const CACHE_TTL = 2 * 60 * 1000 // 2 min — instant tab switches, quick new-site pickup

function isValidSite(item) {
  return (
    item !== null &&
    typeof item === 'object' &&
    typeof item.slug === 'string' &&
    item.slug.length > 0 &&
    typeof item.title === 'string' &&
    item.title.length > 0 &&
    typeof item.url === 'string' &&
    item.url.length > 0
  )
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const { at, sites } = JSON.parse(raw)
    if (!at || Date.now() - at > CACHE_TTL) return null
    if (!Array.isArray(sites) || !sites.every(isValidSite)) return null
    return sites
  } catch {
    return null
  }
}

function writeCache(sites) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), sites }))
  } catch {
    /* storage full or unavailable — caching is a bonus, not a requirement */
  }
}

/** Auto-discovered `/work/*` websites, cached briefly per session. */
export function useWorkSites() {
  const [state, setState] = useState(() => {
    const cached = readCache()
    return cached
      ? { status: 'ready', sites: cached }
      : { status: 'loading', sites: [] }
  })
  const [nonce, setNonce] = useState(0)
  const initialReadyRef = useRef(state.status === 'ready')

  useEffect(() => {
    if (nonce === 0 && initialReadyRef.current) return

    const cached = nonce === 0 ? readCache() : null
    if (cached) {
      setState({ status: 'ready', sites: cached })
      return
    }

    const controller = new AbortController()
    let alive = true

    setState((prev) => (prev.status === 'loading' ? prev : { ...prev, status: 'loading' }))
    ;(async () => {
      try {
        const res = await fetch('/api/work', {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        })
        if (!res.ok) {
          throw new Error(`Work API responded ${res.status}`)
        }
        const data = await res.json()
        if (!Array.isArray(data?.sites)) {
          throw new Error('Invalid work sites payload')
        }
        const sites = data.sites.filter(isValidSite)
        if (!alive) return
        writeCache(sites)
        setState({ status: 'ready', sites })
      } catch (err) {
        if (!alive || err?.name === 'AbortError') return
        setState({ status: 'error', sites: [] })
      }
    })()

    return () => {
      alive = false
      controller.abort()
    }
  }, [nonce])

  const reload = useCallback(() => {
    try {
      sessionStorage.removeItem(CACHE_KEY)
    } catch {
      /* ignore */
    }
    setNonce((n) => n + 1)
  }, [])

  return useMemo(() => ({ ...state, reload }), [state, reload])
}
