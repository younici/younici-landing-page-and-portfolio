import { useEffect, useLayoutEffect, useRef } from 'react'
import { config, glass } from '@millkivey/liquid-glass'

const GLASS_SOURCE_SELECTOR = '#bg-photo'

let cached2dCanvasSupport = null

function has2dCanvasContext() {
  if (cached2dCanvasSupport !== null) {
    return cached2dCanvasSupport
  }
  try {
    const canvas = document.createElement('canvas')
    cached2dCanvasSupport = Boolean(
      canvas && typeof canvas.getContext === 'function' && canvas.getContext('2d'),
    )
  } catch {
    cached2dCanvasSupport = false
  }
  return cached2dCanvasSupport
}

/**
 * Checks whether the current runtime supports `@millkivey/liquid-glass`
 * (browser globals + a cached 2D canvas context probe).
 */
export function canUseLiquidGlass() {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof ResizeObserver === 'undefined' ||
    typeof window.matchMedia !== 'function' ||
    typeof CSS === 'undefined' ||
    typeof HTMLCanvasElement === 'undefined'
  ) {
    return false
  }
  return has2dCanvasContext()
}

/**
 * Attaches `@millkivey/liquid-glass` to `ref.current` when supported and enabled,
 * and schedules a `requestAnimationFrame` refresh when `refreshDeps` change.
 */
export function useLiquidGlass(
  ref,
  { type = 'panel', options, enabled = true, refreshDeps = [] } = {},
) {
  const active = Boolean(enabled && canUseLiquidGlass())
  const optionsRef = useRef(options)
  const prevOptionsRef = useRef(options)
  const didMountRef = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!active || !el) return

    try {
      if (config.source !== GLASS_SOURCE_SELECTOR) {
        config.source = GLASS_SOURCE_SELECTOR
      }
      glass(el, { type, ...optionsRef.current })
    } catch {
      // Gracefully degrade if an exotic browser lacks a required API.
    }

    return () => {
      try {
        glass.remove(el)
      } catch {
        // Ignore cleanup errors if the element was already detached.
      }
    }
  }, [active, ref, type])

  useEffect(() => {
    if (Object.is(prevOptionsRef.current, options)) return
    prevOptionsRef.current = options
    optionsRef.current = options

    const el = ref.current
    if (!active || !el || !options) return

    try {
      glass.get(el)?.set(options)
    } catch {
      // Ignore option update errors on unsupported or detached elements.
    }
  }, [active, options, ref])

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true
      return
    }
    const el = ref.current
    if (!active || !el) return

    const frame = requestAnimationFrame(() => {
      try {
        glass.get(el)?.refresh()
      } catch {
        // Ignore refresh errors on unsupported or detached elements.
      }
    })

    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ref, ...refreshDeps])

  return active
}
