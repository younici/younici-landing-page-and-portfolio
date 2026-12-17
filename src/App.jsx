import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import Background from './components/Background.jsx'
import Header from './components/Header.jsx'
import Footer from './components/Footer.jsx'
import Landing from './components/Landing.jsx'
import Portfolio from './components/Portfolio.jsx'
import { profile } from './config/profile.js'
import { useI18n } from './i18n/index.jsx'
import { useGitHub } from './hooks/useGitHub.js'
import { useWorkSites } from './hooks/useWorkSites.js'
import { useMeasuredHeight } from './hooks/useUi.js'

const normalizeSiteUrl = (url) => String(url || '').replace(/\/+$/, '').toLowerCase()

const ProjectModal = lazy(() => import('./components/ProjectModal.jsx'))

export default function App() {
  const { t } = useI18n()
  const github = useGitHub()
  const rawWorkSites = useWorkSites()
  const workSites = useMemo(() => {
    const extras = profile.workSites ?? []
    const base = {
      status: rawWorkSites.status,
      sites: rawWorkSites.sites,
      reload: rawWorkSites.reload,
    }
    if (extras.length === 0 || base.status === 'loading') return base

    const baseSites = base.status === 'ready' ? base.sites : []
    const seenSlugs = new Set(baseSites.map((s) => s.slug))
    const seenUrls = new Set(baseSites.map((s) => normalizeSiteUrl(s.url)))
    const merged = [...baseSites]

    for (const site of extras) {
      if (seenSlugs.has(site.slug) || seenUrls.has(normalizeSiteUrl(site.url))) continue
      merged.push(site)
    }

    return {
      status: 'ready',
      sites: merged,
      reload: base.reload,
    }
  }, [rawWorkSites.status, rawWorkSites.sites, rawWorkSites.reload])
  const [view, setView] = useState('landing')
  const [activeRepo, setActiveRepo] = useState(null)
  const closeModal = useCallback(() => setActiveRepo(null), [])
  // the grid gets its staggered reveal once, and only on a tap (a drag already
  // moves the cards under the finger, so a second animation would fight it)
  const [stagger, setStagger] = useState(false)
  const seenPortfolioRef = useRef(false)
  const draggingRef = useRef(false)
  const staggerTimerRef = useRef(null)

  const landingRef = useRef(null)
  const portfolioRef = useRef(null)
  const landingHeight = useMeasuredHeight(landingRef)
  const portfolioHeight = useMeasuredHeight(portfolioRef)
  const height = view === 'landing' ? landingHeight : portfolioHeight

  useEffect(() => () => clearTimeout(staggerTimerRef.current), [])

  /** Commit a view change: data-view drives every accent colour on the page. */
  const changeView = useCallback((next) => {
    document.documentElement.dataset.view = next
    setView(next)

    if (next === 'portfolio' && !seenPortfolioRef.current) {
      seenPortfolioRef.current = true
      if (!draggingRef.current) {
        setStagger(true)
        clearTimeout(staggerTimerRef.current)
        staggerTimerRef.current = setTimeout(() => setStagger(false), 1100)
      }
    }

    if (window.scrollY > 4) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
    }
  }, [])

  /** Live drag position of the header thumb — the theme follows the finger. */
  const handleProgress = useCallback((progress) => {
    document.documentElement.style.setProperty('--vp', String(progress))
  }, [])

  const handleDragState = useCallback((dragging) => {
    const root = document.documentElement
    draggingRef.current = dragging
    if (dragging) {
      root.classList.add('is-sliding')
    } else {
      // hand control back to the CSS transition, which springs to data-view
      root.classList.remove('is-sliding')
      root.style.removeProperty('--vp')
    }
  }, [])

  return (
    <>
      <Background />

      <div className="app" inert={Boolean(activeRepo)}>
        <a className="skip-link" href="#main-content">
          {t.skipToContent}
        </a>

        <Header
          view={view}
          onViewChange={changeView}
          onProgress={handleProgress}
          onDragStateChange={handleDragState}
        />

        <main id="main-content" tabIndex={-1} className="app__main">
          <div className="stack" style={height ? { height: `${height}px` } : undefined}>
            <div
              id="view-landing"
              className="stack__layer stack__layer--landing"
              role="tabpanel"
              aria-labelledby="views-landing"
              data-active={view === 'landing'}
              inert={view !== 'landing'}
            >
              <div ref={landingRef} className="stack__measure">
                <Landing github={github} onViewChange={changeView} />
              </div>
            </div>

            <div
              id="view-portfolio"
              className="stack__layer stack__layer--portfolio"
              role="tabpanel"
              aria-labelledby="views-portfolio"
              data-active={view === 'portfolio'}
              data-stagger={stagger}
              inert={view !== 'portfolio'}
            >
              <div ref={portfolioRef} className="stack__measure">
                <Portfolio
                  github={github}
                  workSites={workSites}
                  view={view}
                  onOpen={setActiveRepo}
                />
              </div>
            </div>
          </div>
        </main>

        <Footer />
      </div>

      {activeRepo ? (
        <Suspense fallback={null}>
          <ProjectModal repo={activeRepo} onClose={closeModal} />
        </Suspense>
      ) : null}
    </>
  )
}
