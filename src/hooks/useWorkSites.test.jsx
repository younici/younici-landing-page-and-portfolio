import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useWorkSites } from './useWorkSites.js'

const CACHE_KEY = 'younici.work.sites'

describe('useWorkSites', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('fetches /api/work and transitions from loading to ready', async () => {
    const payload = {
      sites: [
        { slug: 'gamardzhoba', title: 'Шаурма Гамарджоба', url: '/work/gamardzhoba/' },
        { slug: 'delavie', title: 'Кав’ярня Dé La Vie', url: '/work/delavie/' },
      ],
    }

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => payload,
    })

    const { result } = renderHook(() => useWorkSites())
    expect(result.current.status).toBe('loading')
    expect(result.current.sites).toEqual([])

    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.sites).toEqual(payload.sites)
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/work',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    expect(JSON.parse(sessionStorage.getItem(CACHE_KEY)).sites).toEqual(payload.sites)
  })

  it('reads fresh sessionStorage cache without calling fetch', () => {
    const cachedSites = [{ slug: 'cached', title: 'Cached Site', url: '/work/cached/' }]
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), sites: cachedSites }))
    globalThis.fetch = vi.fn()

    const { result } = renderHook(() => useWorkSites())
    expect(result.current.status).toBe('ready')
    expect(result.current.sites).toEqual(cachedSites)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('ignores expired sessionStorage cache and fetches fresh data', async () => {
    const staleSites = [{ slug: 'stale', title: 'Stale Site', url: '/work/stale/' }]
    const freshSites = [{ slug: 'fresh', title: 'Fresh Site', url: '/work/fresh/' }]
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ at: Date.now() - 3 * 60 * 1000, sites: staleSites }),
    )
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ sites: freshSites }),
    })

    const { result } = renderHook(() => useWorkSites())
    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.sites).toEqual(freshSites)
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('handles HTTP errors and invalid response payloads', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
    })

    const { result } = renderHook(() => useWorkSites())
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.sites).toEqual([])

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ sites: 'not-an-array' }),
    })

    act(() => {
      result.current.reload()
    })
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.sites).toEqual([])
  })

  it('reload() clears sessionStorage cache and re-fetches fresh sites', async () => {
    const oldSites = [{ slug: 'old', title: 'Old Site', url: '/work/old/' }]
    const newSites = [{ slug: 'new', title: 'New Site', url: '/work/new/' }]
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), sites: oldSites }))

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ sites: newSites }),
    })

    const { result } = renderHook(() => useWorkSites())
    expect(result.current.status).toBe('ready')
    expect(result.current.sites).toEqual(oldSites)

    act(() => {
      result.current.reload()
    })

    await waitFor(() => expect(result.current.sites).toEqual(newSites))
    expect(result.current.status).toBe('ready')
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('aborts in-flight request on unmount', () => {
    let capturedSignal
    globalThis.fetch = vi.fn((_url, opts) => {
      capturedSignal = opts.signal
      return new Promise(() => {})
    })

    const { unmount } = renderHook(() => useWorkSites())
    expect(capturedSignal.aborted).toBe(false)
    unmount()
    expect(capturedSignal.aborted).toBe(true)
  })
})
