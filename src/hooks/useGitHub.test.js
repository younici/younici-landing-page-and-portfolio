import { describe, expect, it } from 'vitest'

import { prepareRepos } from './useGitHub.js'

describe('younici prepareRepos', () => {
  it('includes public forks when includeForks is enabled while filtering private and hidden repos', () => {
    const raw = [
      {
        id: 1,
        name: 'uniplayer',
        full_name: 'younici/uniplayer',
        fork: true,
        private: false,
        pushed_at: '2026-12-16T00:00:00Z',
      },
      {
        id: 2,
        name: 'secret-repo',
        full_name: 'younici/secret-repo',
        fork: false,
        private: true,
        pushed_at: '2026-12-17T00:00:00Z',
      },
      {
        id: 3,
        name: 'hidden-one',
        full_name: 'younici/hidden-one',
        fork: false,
        private: false,
        pushed_at: '2026-12-17T00:00:00Z',
      },
    ]

    const result = prepareRepos(raw, {
      includeForks: true,
      pinnedRepos: [],
      hiddenRepos: ['hidden-one'],
    })

    expect(result.map((r) => r.name)).toEqual(['uniplayer'])
  })
})
