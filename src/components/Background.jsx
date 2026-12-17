import { useCallback, useEffect, useRef, useState } from 'react'

import { isLowPowerDevice } from '../hooks/useLiquidGlass.js'
import bgUrl from '../../images/first_bg.webp'
import bgSmUrl from '../../images/first_bg-sm.webp'

/**
 * Fixed photo + gradient scrim + accent glows that follow the active view,
 * and on full-power hover devices a soft light that trails the cursor.
 * Cursor coordinates are written directly onto the leaf element so moving
 * the mouse never invalidates styles on the whole DOM.
 */
export default function Background() {
  const lite = isLowPowerDevice()
  const [loaded, setLoaded] = useState(false)
  const [pointing, setPointing] = useState(false)
  const pointingRef = useRef(false)
  const photoRef = useRef(null)
  const cursorRef = useRef(null)

  const markLoaded = useCallback(() => setLoaded(true), [])

  useEffect(() => {
    if (photoRef.current?.complete) setLoaded(true)
  }, [])

  useEffect(() => {
    if (lite) return
    const canHover =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (!canHover) return

    let frame = 0
    let x = null
    let y = null
    let pointerDirty = false

    const apply = () => {
      frame = 0
      if (pointerDirty && cursorRef.current && x !== null) {
        pointerDirty = false
        cursorRef.current.style.setProperty('--px', `${x}px`)
        cursorRef.current.style.setProperty('--py', `${y}px`)
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply)
    }

    const onMove = (event) => {
      if (event.pointerType === 'touch') return
      x = event.clientX
      y = event.clientY
      pointerDirty = true
      if (!pointingRef.current) {
        pointingRef.current = true
        setPointing(true)
      }
      schedule()
    }
    const onLeave = () => {
      pointingRef.current = false
      setPointing(false)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [lite])

  return (
    <div
      className={`bg${loaded ? ' is-loaded' : ''}${pointing ? ' is-pointing' : ''}`}
      aria-hidden="true"
    >
      <img
        id="bg-photo"
        ref={photoRef}
        className="bg__photo"
        src={bgUrl}
        srcSet={`${bgSmUrl} 960w, ${bgUrl} 1920w`}
        sizes="100vw"
        alt=""
        width="1920"
        height="1440"
        decoding="async"
        fetchPriority="high"
        onLoad={markLoaded}
        onError={markLoaded}
      />
      <div className="bg__glow bg__glow--cool" />
      <div className="bg__glow bg__glow--warm" />
      <div className="bg__scrim" />
      {!lite ? <div ref={cursorRef} className="bg__cursor" /> : null}
    </div>
  )
}
