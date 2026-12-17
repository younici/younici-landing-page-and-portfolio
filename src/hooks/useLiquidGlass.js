import { useEffect, useLayoutEffect, useRef } from 'react'
import { config, glass } from '@millkivey/liquid-glass'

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
 * Detects low-power devices, reduced-motion preferences, data-saver mode,
 * and narrow coarse-pointer viewports so heavy glass/cursor effects can degrade
 * cleanly to lightweight native CSS.
 */
export function isLowPowerDevice() {
  if (typeof window === 'undefined') return true
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      return true
    }
    if (typeof navigator !== 'undefined') {
      if (navigator.connection?.saveData === true) {
        return true
      }
      if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4) {
        return true
      }
      if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4) {
        return true
      }
    }
    if (
      window.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches &&
      window.innerWidth <= 900
    ) {
      return true
    }
  } catch {
    return false
  }
  return false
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

function supportsEngineForType(type) {
  if (type === 'tabs') {
    return config.engine === 'live' || config.engine === 'copy'
  }
  return config.engine === 'live'
}

/**
 * Attaches `@millkivey/liquid-glass` to `ref.current` when supported and enabled,
 * and schedules a `requestAnimationFrame` refresh when `refreshDeps` change.
 */
export function useLiquidGlass(
  ref,
  { type = 'panel', options, enabled = true, refreshDeps = [] } = {},
) {
  const active = Boolean(
    enabled &&
      !isLowPowerDevice() &&
      canUseLiquidGlass() &&
      supportsEngineForType(type),
  )
  const optionsRef = useRef(options)
  const prevOptionsRef = useRef(options)
  const didMountRef = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!active || !el) return

    try {
      // Keep source null so copy-engine browsers (Safari/Firefox) never spawn
      // a Mirror clone of #bg-photo on top of .bg__scrim.
      config.source = null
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
