import { render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockRefresh = vi.fn()
const mockSet = vi.fn()
const mockGlassGet = vi.fn()
const mockGlassRemove = vi.fn()
const mockGlass = vi.fn()
const mockConfig = { engine: 'live', source: null }

vi.mock('@millkivey/liquid-glass', () => {
  mockGlass.get = mockGlassGet
  mockGlass.remove = mockGlassRemove
  return {
    config: mockConfig,
    glass: mockGlass,
  }
})

function TestSurface({ options, type = 'panel', enabled = true, refreshDeps = [], onActive }) {
  const ref = useRef(null)
  const { useLiquidGlass } = TestSurface.hookModule
  const active = useLiquidGlass(ref, { type, options, enabled, refreshDeps })
  onActive?.(active)
  return <div ref={ref} data-testid="glass-target" />
}

describe('useLiquidGlass', () => {
  const originalResizeObserver = globalThis.ResizeObserver
  const originalMatchMedia = window.matchMedia
  const originalCSS = globalThis.CSS
  const originalGetContext = HTMLCanvasElement.prototype.getContext
  const originalRAF = globalThis.requestAnimationFrame
  const originalCancelRAF = globalThis.cancelAnimationFrame
  const originalHardwareConcurrency = Object.getOwnPropertyDescriptor(
    navigator,
    'hardwareConcurrency',
  )
  const originalDeviceMemory = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory')
  const originalConnection = Object.getOwnPropertyDescriptor(navigator, 'connection')

  beforeEach(async () => {
    vi.resetModules()
    vi.clearAllMocks()
    mockConfig.engine = 'live'
    mockConfig.source = null
    mockGlassGet.mockReturnValue({ refresh: mockRefresh, set: mockSet })
    TestSurface.hookModule = await import('./useLiquidGlass.js')
  })

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver
    window.matchMedia = originalMatchMedia
    globalThis.CSS = originalCSS
    HTMLCanvasElement.prototype.getContext = originalGetContext
    globalThis.requestAnimationFrame = originalRAF
    globalThis.cancelAnimationFrame = originalCancelRAF

    if (originalHardwareConcurrency) {
      Object.defineProperty(navigator, 'hardwareConcurrency', originalHardwareConcurrency)
    } else {
      delete navigator.hardwareConcurrency
    }
    if (originalDeviceMemory) {
      Object.defineProperty(navigator, 'deviceMemory', originalDeviceMemory)
    } else {
      delete navigator.deviceMemory
    }
    if (originalConnection) {
      Object.defineProperty(navigator, 'connection', originalConnection)
    } else {
      delete navigator.connection
    }
  })

  it('canUseLiquidGlass() safely returns false in JSDOM without crashing', async () => {
    const { canUseLiquidGlass } = TestSurface.hookModule
    expect(canUseLiquidGlass()).toBe(false)

    // Even if globals are present and getContext throws, it must safely return false.
    vi.resetModules()
    globalThis.ResizeObserver = class ResizeObserver {}
    window.matchMedia = vi.fn(() => ({ matches: false }))
    globalThis.CSS = globalThis.CSS || {}
    HTMLCanvasElement.prototype.getContext = vi.fn(() => {
      throw new Error('Not implemented in JSDOM')
    })

    const freshModule = await import('./useLiquidGlass.js')
    expect(freshModule.canUseLiquidGlass()).toBe(false)
  })

  it('does not attach glass in JSDOM when unsupported', () => {
    let isActive
    render(
      <TestSurface
        onActive={(active) => {
          isActive = active
        }}
      />,
    )

    expect(isActive).toBe(false)
    expect(mockGlass).not.toHaveBeenCalled()
    expect(mockConfig.source).toBeNull()
  })

  describe('with browser APIs mocked', () => {
    beforeEach(async () => {
      vi.resetModules()
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      window.matchMedia = vi.fn(() => ({ matches: false }))
      globalThis.CSS = globalThis.CSS || {}
      HTMLCanvasElement.prototype.getContext = vi.fn(() => ({}))

      Object.defineProperty(navigator, 'hardwareConcurrency', {
        configurable: true,
        value: 8,
      })
      Object.defineProperty(navigator, 'deviceMemory', {
        configurable: true,
        value: 8,
      })
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { saveData: false },
      })

      let nextFrameId = 1
      globalThis.requestAnimationFrame = vi.fn((cb) => {
        cb(0)
        return nextFrameId++
      })
      globalThis.cancelAnimationFrame = vi.fn()

      TestSurface.hookModule = await import('./useLiquidGlass.js')
    })

    it('sets config.source to null, calls glass(), refreshes on refreshDeps changes, and cleans up on unmount', () => {
      mockConfig.source = '#bg-photo'
      let activeState = false
      const { getByTestId, rerender, unmount } = render(
        <TestSurface
          type="panel"
          options={{ blur: 6, depth: 30 }}
          refreshDeps={['en']}
          onActive={(active) => {
            activeState = active
          }}
        />,
      )

      const target = getByTestId('glass-target')

      expect(activeState).toBe(true)
      expect(mockConfig.source).toBeNull()
      expect(mockGlass).toHaveBeenCalledTimes(1)
      expect(mockGlass).toHaveBeenCalledWith(target, {
        type: 'panel',
        blur: 6,
        depth: 30,
      })
      expect(mockRefresh).not.toHaveBeenCalled()
      expect(mockSet).not.toHaveBeenCalled()

      mockRefresh.mockClear()
      mockGlass.mockClear()

      rerender(
        <TestSurface
          type="panel"
          options={{ blur: 8, depth: 32 }}
          refreshDeps={['uk']}
          onActive={(active) => {
            activeState = active
          }}
        />,
      )

      expect(mockGlass).not.toHaveBeenCalled()
      expect(mockGlassGet).toHaveBeenCalledWith(target)
      expect(mockSet).toHaveBeenCalledWith({ blur: 8, depth: 32 })
      expect(mockRefresh).toHaveBeenCalledTimes(1)

      unmount()
      expect(mockGlassRemove).toHaveBeenCalledTimes(1)
      expect(mockGlassRemove).toHaveBeenCalledWith(target)
    })

    it('skips type: panel when config.engine is copy (Safari native CSS fallback)', () => {
      mockConfig.engine = 'copy'
      let activeState = true

      render(
        <TestSurface
          type="panel"
          onActive={(active) => {
            activeState = active
          }}
        />,
      )

      expect(activeState).toBe(false)
      expect(mockGlass).not.toHaveBeenCalled()
    })

    it('attaches type: tabs on both live and copy engines when not low-power', () => {
      mockConfig.engine = 'live'
      let liveActive = false
      const { unmount } = render(
        <TestSurface
          type="tabs"
          onActive={(active) => {
            liveActive = active
          }}
        />,
      )
      expect(liveActive).toBe(true)
      expect(mockGlass).toHaveBeenCalledTimes(1)
      unmount()

      mockGlass.mockClear()
      mockConfig.engine = 'copy'
      mockConfig.source = '#bg-photo'
      let copyActive = false
      render(
        <TestSurface
          type="tabs"
          onActive={(active) => {
            copyActive = active
          }}
        />,
      )
      expect(copyActive).toBe(true)
      expect(mockConfig.source).toBeNull()
      expect(mockGlass).toHaveBeenCalledTimes(1)
    })

    it('skips attachment when isLowPowerDevice() is true (reduced motion or low core count)', () => {
      const { isLowPowerDevice } = TestSurface.hookModule

      window.matchMedia = vi.fn((query) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
      }))
      expect(isLowPowerDevice()).toBe(true)

      let reducedActive = true
      const first = render(
        <TestSurface
          type="tabs"
          onActive={(active) => {
            reducedActive = active
          }}
        />,
      )
      expect(reducedActive).toBe(false)
      expect(mockGlass).not.toHaveBeenCalled()
      first.unmount()

      window.matchMedia = vi.fn(() => ({ matches: false }))
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        configurable: true,
        value: 4,
      })
      expect(isLowPowerDevice()).toBe(true)

      let lowCoreActive = true
      render(
        <TestSurface
          type="panel"
          onActive={(active) => {
            lowCoreActive = active
          }}
        />,
      )
      expect(lowCoreActive).toBe(false)
      expect(mockGlass).not.toHaveBeenCalled()
    })

    it('respects enabled = false and removes glass when disabled', () => {
      let activeState = true
      const { getByTestId, rerender } = render(
        <TestSurface
          enabled={true}
          onActive={(active) => {
            activeState = active
          }}
        />,
      )

      const target = getByTestId('glass-target')
      expect(activeState).toBe(true)
      expect(mockGlass).toHaveBeenCalledTimes(1)

      rerender(
        <TestSurface
          enabled={false}
          onActive={(active) => {
            activeState = active
          }}
        />,
      )

      expect(activeState).toBe(false)
      expect(mockGlassRemove).toHaveBeenCalledWith(target)
    })

    it('swallows errors if glass() throws on an exotic browser', () => {
      mockGlass.mockImplementationOnce(() => {
        throw new Error('Unsupported SVG filter')
      })

      expect(() => render(<TestSurface />)).not.toThrow()
    })
  })
})
