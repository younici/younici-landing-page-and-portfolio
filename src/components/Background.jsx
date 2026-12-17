import { useCallback, useEffect, useRef, useState } from 'react'

import bgUrl from '../../images/first_bg.webp'
import bgSmUrl from '../../images/first_bg-sm.webp'

/**
 * Fixed photo + gradient scrim + accent glows that follow the active view,
 * a soft light that trails the cursor and a film-grain layer. Scroll parallax
 * and cursor coordinates are written directly onto their leaf elements so
 * moving the mouse or scrolling never invalidates styles on the whole DOM.
 */
export default function Background() {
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
    let frame = 0
    let scrollY = window.scrollY
    let scrollDirty = false
    let x = null
    let y = null
    let pointerDirty = false

    const canHover =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches

    const apply = () => {
      frame = 0
      if (scrollDirty && photoRef.current) {
        scrollDirty = false
        photoRef.current.style.setProperty('--sy', String(scrollY))
      }
      if (pointerDirty && cursorRef.current && x !== null) {
        pointerDirty = false
        cursorRef.current.style.setProperty('--px', `${x}px`)
        cursorRef.current.style.setProperty('--py', `${y}px`)
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply)
    }

    const onScroll = () => {
      scrollY = window.scrollY
      scrollDirty = true
      schedule()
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

    window.addEventListener('scroll', onScroll, { passive: true })
    if (canHover) {
      window.addEventListener('pointermove', onMove, { passive: true })
      document.addEventListener('pointerleave', onLeave)
    }

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      if (canHover) {
        window.removeEventListener('pointermove', onMove)
        document.removeEventListener('pointerleave', onLeave)
      }
    }
  }, [])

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
      <div ref={cursorRef} className="bg__cursor" />
      <div className="bg__grain" />
    </div>
  )
}
