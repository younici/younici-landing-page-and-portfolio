import { useI18n } from '../i18n/index.jsx'
import { setSheen } from '../hooks/useUi.js'
import { ExternalIcon } from './Icons.jsx'

/**
 * Deliberately minimal: the site's name and one way out. The link is the
 * only interactive element; its ::after is stretched over the whole card, so
 * the card is one big hit area while the pill stays the visible affordance.
 */
export default function SiteCard({ site, index = 0 }) {
  const { t } = useI18n()

  return (
    <article
      className="site vfade surface glass r-lg interactive"
      style={{ '--i': index }}
      onPointerMove={setSheen}
    >
      <h3 className="site__title">{site.title}</h3>

      <a
        className="site__visit"
        href={site.url}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={`${t.sites.visit}: ${site.title} (${t.sites.newTab})`}
      >
        <span className="site__pill">
          <span>{t.sites.visit}</span>
          <span className="site__pill-icon">
            <ExternalIcon />
          </span>
        </span>
      </a>
    </article>
  )
}
