import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { I18nProvider } from '../i18n/index.jsx'
import Portfolio from './Portfolio.jsx'

const github = {
  status: 'ready',
  errorKind: null,
  reload: () => {},
  repos: [
    {
      id: 1,
      displayName: 'Repo One',
      description: 'A repository',
      topics: [],
      language: 'Python',
      stars: 0,
      pushedAt: '2025-01-01T00:00:00Z',
    },
  ],
}

const workSites = {
  status: 'ready',
  reload: () => {},
  sites: [
    { slug: 'alpha', title: 'Alpha Studio', url: 'https://younici.com/work/alpha/' },
    { slug: 'beta', title: 'Beta Shop', url: 'https://younici.com/work/beta/' },
  ],
}

function ui(props = {}) {
  return (
    <I18nProvider>
      <Portfolio github={github} workSites={workSites} view="portfolio" onOpen={() => {}} {...props} />
    </I18nProvider>
  )
}

const tab = (name) => screen.getByRole('tab', { name })

describe('Portfolio sub-tabs', () => {
  beforeEach(() => {
    localStorage.setItem('younici.lang', 'en')
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('opens on the websites tab by default', () => {
    render(ui())
    expect(tab('Sites')).toHaveAttribute('aria-selected', 'true')
    expect(tab('GitHub')).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Websites')
    expect(screen.getByText('Alpha Studio')).toBeInTheDocument()
    expect(screen.queryByText('Repo One')).not.toBeInTheDocument()
  })

  it('switches to the GitHub repositories', () => {
    render(ui())
    fireEvent.click(tab('GitHub'))
    expect(tab('GitHub')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Projects')
    expect(screen.getByText('Repo One')).toBeInTheDocument()
    expect(screen.queryByText('Alpha Studio')).not.toBeInTheDocument()
  })

  it('goes back to websites whenever Portfolio is re-entered', () => {
    const { rerender } = render(ui())
    fireEvent.click(tab('GitHub'))
    rerender(ui({ view: 'landing' }))
    rerender(ui({ view: 'portfolio' }))
    expect(tab('Sites')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Alpha Studio')).toBeInTheDocument()
  })

  it('resets to websites after leaving, once the view has faded out', () => {
    vi.useFakeTimers()
    const { rerender } = render(ui())
    fireEvent.click(tab('GitHub'))
    rerender(ui({ view: 'landing' }))
    expect(tab('GitHub')).toHaveAttribute('aria-selected', 'true')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(tab('Sites')).toHaveAttribute('aria-selected', 'true')
  })

  it('renders site cards with only the title and a visit link', () => {
    render(ui())
    const title = screen.getByRole('heading', { level: 3, name: 'Alpha Studio' })
    const card = title.closest('article')
    const links = within(card).getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', 'https://younici.com/work/alpha/')
    expect(links[0]).toHaveAttribute('target', '_blank')
    expect(links[0].getAttribute('rel')).toContain('noopener')
    expect(links[0]).toHaveTextContent('Visit')
    expect(card.textContent).toBe('Alpha StudioVisit')
    expect(card.querySelectorAll('p, img, button, ul')).toHaveLength(0)
  })

  it('shows loading, empty and error states for websites', () => {
    const reload = vi.fn()
    const { rerender } = render(ui({ workSites: { status: 'loading', sites: [], reload } }))
    expect(screen.getByLabelText('Loading websites…')).toHaveAttribute('aria-busy', 'true')

    rerender(ui({ workSites: { status: 'ready', sites: [], reload } }))
    expect(screen.getByText('No websites published yet.')).toBeInTheDocument()

    rerender(ui({ workSites: { status: 'error', sites: [], reload } }))
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('translates the sub-tabs and the visit button', () => {
    localStorage.setItem('younici.lang', 'ru')
    render(ui())
    expect(tab('Сайты')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByText('Перейти')).toHaveLength(2)
  })
})
