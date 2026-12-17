import { useEffect, useRef, useState } from 'react'

import { useI18n } from '../i18n/index.jsx'
import { useLiquidGlass } from '../hooks/useLiquidGlass.js'
import GlassSegmented from './GlassSegmented.jsx'
import ProjectCard from './ProjectCard.jsx'
import SiteCard from './SiteCard.jsx'
import { CodeIcon, GitHubIcon, GlobeIcon } from './Icons.jsx'
import '../styles/portfolio.css'

const DEFAULT_TAB = 'sites'
// matches --dur-slow: the layer has finished fading out by then
const LEAVE_RESET_MS = 760
const NO_SITES = { status: 'loading', sites: [], reload: () => {} }
const PANEL_OPTIONS = { type: 'panel' }

function SkeletonCard({ index }) {
  const cardRef = useRef(null)
  useLiquidGlass(cardRef, PANEL_OPTIONS)

  return (
    <div ref={cardRef} className="project project--skeleton vfade surface glass r-lg" style={{ '--i': index }}>
      <div className="skeleton" style={{ width: '58%', height: '1.25rem' }} />
      <div className="skeleton" style={{ width: '100%', height: '0.8rem' }} />
      <div className="skeleton" style={{ width: '82%', height: '0.8rem' }} />
      <div className="project__meta">
        <div className="skeleton" style={{ width: '4.5rem', height: '0.75rem' }} />
        <div className="skeleton" style={{ width: '5.5rem', height: '0.75rem' }} />
      </div>
    </div>
  )
}

function SiteSkeleton({ index }) {
  const cardRef = useRef(null)
  useLiquidGlass(cardRef, PANEL_OPTIONS)

  return (
    <div ref={cardRef} className="site site--skeleton vfade surface glass r-lg" style={{ '--i': index }}>
      <div className="site__skeleton-title">
        <div className="skeleton" style={{ width: '72%', height: '1.35rem' }} />
        <div className="skeleton" style={{ width: '44%', height: '1.35rem' }} />
      </div>
      <div className="skeleton site__skeleton-pill" />
    </div>
  )
}

function Notice({ icon, title, text, action }) {
  const noticeRef = useRef(null)
  useLiquidGlass(noticeRef, PANEL_OPTIONS)

  return (
    <div ref={noticeRef} className="notice vfade surface glass r-lg" role={action ? 'alert' : undefined}>
      <span className="notice__icon">{icon}</span>
      <div className="notice__body">
        <p className="notice__title">{title}</p>
        {text ? <p className="notice__text">{text}</p> : null}
      </div>
      {action}
    </div>
  )
}

function SitesPanel({ workSites }) {
  const { t } = useI18n()
  const { status, sites, reload } = workSites

  if (status === 'loading') {
    return (
      <div className="portfolio__grid portfolio__grid--sites" aria-busy="true" aria-label={t.sites.loading}>
        {Array.from({ length: 3 }, (_, i) => (
          <SiteSkeleton key={i} index={i} />
        ))}
      </div>
    )
  }

  if (status === 'error') {
    return (
      <Notice
        icon={<GlobeIcon />}
        title={t.sites.error}
        text={t.sites.errorText}
        action={
          <button type="button" className="btn btn--accent" onClick={reload}>
            {t.portfolio.retry}
          </button>
        }
      />
    )
  }

  if (sites.length === 0) {
    return <Notice icon={<GlobeIcon />} title={t.sites.empty} />
  }

  return (
    <div className="portfolio__grid portfolio__grid--sites">
      {sites.map((site, index) => (
        <SiteCard key={site.slug} site={site} index={index} />
      ))}
    </div>
  )
}

function GitHubPanel({ github, onOpen }) {
  const { t } = useI18n()
  const { status, repos, errorKind, reload } = github

  if (status === 'loading') {
    return (
      <div className="portfolio__grid" aria-busy="true" aria-label={t.portfolio.loading}>
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonCard key={i} index={i} />
        ))}
      </div>
    )
  }

  if (status === 'error') {
    const message =
      errorKind === 'rate-limit'
        ? t.portfolio.rateLimited
        : errorKind === 'offline'
          ? t.portfolio.offline
          : t.portfolio.error
    return (
      <Notice
        icon={<CodeIcon />}
        title={t.portfolio.error}
        text={message}
        action={
          <button type="button" className="btn btn--accent" onClick={reload}>
            {t.portfolio.retry}
          </button>
        }
      />
    )
  }

  if (repos.length === 0) {
    return <Notice icon={<CodeIcon />} title={t.portfolio.empty} />
  }

  return (
    <div className="portfolio__grid">
      {repos.map((repo, index) => (
        <ProjectCard key={repo.id} repo={repo} index={index} onOpen={onOpen} />
      ))}
    </div>
  )
}

export default function Portfolio({ github, workSites = NO_SITES, view = 'portfolio', onOpen }) {
  const { t, plural, formatNumber } = useI18n()
  const [tab, setTab] = useState(DEFAULT_TAB)
  // true only after a tap on the sub-slider, so the panel entrance never
  // plays on first open (that's the stagger's job) or on silent resets
  const [switched, setSwitched] = useState(false)
  const [prevView, setPrevView] = useState(view)

  // Entering Portfolio always lands on the websites tab. Done during render
  // (not in an effect) so there's never a frame showing the previous tab.
  if (view !== prevView) {
    setPrevView(view)
    if (view === 'portfolio' && tab !== DEFAULT_TAB) {
      setTab(DEFAULT_TAB)
      setSwitched(false)
    }
  }

  // Leaving: also reset once the layer has faded out, so a later drag of
  // the header thumb already previews the websites tab.
  useEffect(() => {
    if (view === 'portfolio') return undefined
    const timer = setTimeout(() => {
      setTab(DEFAULT_TAB)
      setSwitched(false)
    }, LEAVE_RESET_MS)
    return () => clearTimeout(timer)
  }, [view])

  const changeTab = (next) => {
    setTab(next)
    setSwitched(true)
  }

  const isSites = tab === 'sites'
  const count = isSites
    ? workSites.status === 'ready'
      ? workSites.sites.length
      : 0
    : github.status === 'ready'
      ? github.repos.length
      : 0

  const options = [
    {
      value: 'sites',
      controls: 'portfolio-panel',
      ariaLabel: t.portfolio.tabs.sites,
      label: (
        <span className="seg-tab">
          <GlobeIcon />
          {t.portfolio.tabs.sites}
        </span>
      ),
    },
    {
      value: 'github',
      controls: 'portfolio-panel',
      ariaLabel: t.portfolio.tabs.github,
      label: (
        <span className="seg-tab">
          <GitHubIcon />
          {t.portfolio.tabs.github}
        </span>
      ),
    },
  ]

  return (
    <section
      className="portfolio"
      aria-labelledby="portfolio-title"
      data-tab={tab}
      data-motion={switched ? 'switch' : undefined}
    >
      {/* plain wrapper: no opacity/filter/transform, the glass sits on .vfade */}
      <div className="portfolio__switch">
        <GlassSegmented
          options={options}
          value={tab}
          onChange={changeTab}
          ariaLabel={t.portfolio.tabs.aria}
          idPrefix="ptabs"
          className="seg--sub vfade"
        />
      </div>

      <div className="portfolio__head vfade" key={`head-${tab}`}>
        <h2 className="section-title" id="portfolio-title">
          {isSites ? t.sites.title : t.portfolio.title}
        </h2>
        <p className="portfolio__sub">
          <span>{isSites ? t.sites.subtitle : t.portfolio.subtitle}</span>
          {count > 0 ? (
            <>
              <span className="portfolio__sep" aria-hidden="true" />
              <span>
                {formatNumber(count)} {plural(count, isSites ? t.sites.counter : t.portfolio.counter)}
              </span>
            </>
          ) : null}
        </p>
      </div>

      <div
        className="portfolio__panel"
        id="portfolio-panel"
        role="tabpanel"
        aria-labelledby={`ptabs-${tab}`}
        key={`panel-${tab}`}
      >
        {isSites ? (
          <SitesPanel workSites={workSites} />
        ) : (
          <GitHubPanel github={github} onOpen={onOpen} />
        )}
      </div>
    </section>
  )
}
