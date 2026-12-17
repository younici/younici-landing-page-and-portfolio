// @vitest-environment node
import http from 'node:http'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createServer,
  decodeHtmlEntities,
  discoverWorkSites,
  extractSiteTitle,
  parseNginxWorkLocations,
  prettifySlug,
} from './index.mjs'

describe('parseNginxWorkLocations', () => {
  it('parses real gamardzhoba & delavie blocks and ignores comments & nested subpaths', () => {
    const conf = `
server {
    listen 80;
    server_name younici.com;

    # location ^~ /work/commented-out/ {
    #     proxy_pass http://127.0.0.1:3999/;
    # }

    location ^~ /work/gamardzhoba/ {
        proxy_pass http://127.0.0.1:3005/; # inline comment
        proxy_http_version 1.1;
        if ($request_method = OPTIONS) {
            return 204;
        }
    }

    location ^~ /work/gamardzhoba/api/ {
        proxy_pass http://127.0.0.1:3005/api/;
    }

    location ^~ /work/delavie {
        proxy_pass http://127.0.0.1:3006/;
    }

    location = /work/landing {
        root /var/www/custom;
    }

    location /work/static-alias/ {
        alias /var/www/aliases/static-alias/;
    }

    location /work/nested/deep/path {
        proxy_pass http://127.0.0.1:3099/;
    }

    location ~ ^/work/regex-skip {
        return 404;
    }
}
`
    const parsed = parseNginxWorkLocations(conf)
    expect(parsed).toEqual([
      {
        slug: 'gamardzhoba',
        url: '/work/gamardzhoba/',
        proxyPass: 'http://127.0.0.1:3005/',
        aliasPath: null,
        rootPath: null,
        indexPath: null,
      },
      {
        slug: 'delavie',
        url: '/work/delavie/',
        proxyPass: 'http://127.0.0.1:3006/',
        aliasPath: null,
        rootPath: null,
        indexPath: null,
      },
      {
        slug: 'landing',
        url: '/work/landing/',
        proxyPass: null,
        aliasPath: null,
        rootPath: '/var/www/custom',
        indexPath: path.join('/var/www/custom', 'work', 'landing', 'index.html'),
      },
      {
        slug: 'static-alias',
        url: '/work/static-alias/',
        proxyPass: null,
        aliasPath: '/var/www/aliases/static-alias/',
        rootPath: null,
        indexPath: path.join('/var/www/aliases/static-alias/', 'index.html'),
      },
    ])
  })
})

describe('extractSiteTitle & entity decoding', () => {
  it('extracts and trims real SEO taglines cleanly', () => {
    const html1 =
      '<html><head><title>Шаурма Гамарджоба — Грузинський стрітфуд та шаурма у Житомирі</title></head></html>'
    const html2 =
      '<html><head><title>Кав’ярня Dé La Vie · Кольорові лате, сінабони та коворкінг у Житомирі</title></head></html>'
    const html3 = '<html><head><title>Studio Name | Creative Agency</title></head></html>'
    const html4 = '<html><head><title>Coffee Lab – Specialty Roasters</title></head></html>'

    expect(extractSiteTitle(html1, 'gamardzhoba')).toBe('Шаурма Гамарджоба')
    expect(extractSiteTitle(html2, 'delavie')).toBe('Кав’ярня Dé La Vie')
    expect(extractSiteTitle(html3, 'studio')).toBe('Studio Name')
    expect(extractSiteTitle(html4, 'coffee-lab')).toBe('Coffee Lab')
  })

  it('decodes named and numeric HTML entities without double-unescaping', () => {
    expect(
      decodeHtmlEntities('Tom &amp; Jerry &lt;3&gt; &quot;Hi&quot; &#39;A&#39; &apos;B&apos;&nbsp;&#1055;&#x41F; &amp;lt;'),
    ).toBe('Tom & Jerry <3> "Hi" \'A\' \'B\' ПП &lt;')

    const html = '<title>Rock &amp; Roll&#39;s Bakery &mdash; Fresh &nbsp; Bread</title>'
    expect(extractSiteTitle(html, 'bakery')).toBe("Rock & Roll's Bakery")
  })

  it('keeps full title when no tagline separator exists and falls back to prettified slug', () => {
    expect(extractSiteTitle('<title>Simple Portfolio</title>', 'simple')).toBe('Simple Portfolio')
    expect(extractSiteTitle('<html><body>No title</body></html>', 'foo-bar')).toBe('Foo Bar')
    expect(extractSiteTitle(null, 'my_cool-site')).toBe('My Cool Site')
    expect(prettifySlug('foo-bar')).toBe('Foo Bar')
  })
})

describe('discoverWorkSites & createServer', () => {
  let tmpDir
  let nginxDir
  let staticDir1
  let staticDir2

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'work-api-test-'))
    nginxDir = path.join(tmpDir, 'sites-enabled')
    const sitesAvailable = path.join(tmpDir, 'sites-available')
    staticDir1 = path.join(tmpDir, 'www-work')
    staticDir2 = path.join(tmpDir, 'root-work')

    await mkdir(nginxDir, { recursive: true })
    await mkdir(sitesAvailable, { recursive: true })
    await mkdir(path.join(staticDir1, 'gamardzhoba'), { recursive: true })
    await mkdir(path.join(staticDir1, 'local-landing'), { recursive: true })
    await mkdir(path.join(staticDir2, 'empty-app'), { recursive: true })

    const confPath = path.join(sitesAvailable, 'younici-portfolio')
    await writeFile(
      confPath,
      `
      location ^~ /work/gamardzhoba/ {
          proxy_pass http://127.0.0.1:3005/;
      }
      location ^~ /work/delavie {
          proxy_pass http://127.0.0.1:3006/;
      }
      `,
      'utf8',
    )
    await symlink(confPath, path.join(nginxDir, 'younici-portfolio'))

    await writeFile(
      path.join(staticDir1, 'gamardzhoba', 'index.html'),
      '<title>Fallback Static Title</title>',
      'utf8',
    )
    await writeFile(
      path.join(staticDir1, 'local-landing', 'index.html'),
      '<title>Local Landing | Demo Page</title>',
      'utf8',
    )
  })

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true })
  })

  it('merges nginx proxy sites and static directories, deduplicating by slug', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === 'http://127.0.0.1:3005/') {
        return new Response(
          '<title>Шаурма Гамарджоба — Грузинський стрітфуд</title>',
          { status: 200 },
        )
      }
      if (url === 'http://127.0.0.1:3006/') {
        throw new Error('ECONNREFUSED')
      }
      return new Response('', { status: 404 })
    })

    const sites = await discoverWorkSites({
      nginxConfigDir: nginxDir,
      staticWorkDirs: `${staticDir1},${staticDir2},${path.join(tmpDir, 'missing')}`,
      extraSites: [],
      fetchImpl: fetchMock,
    })

    expect(sites).toEqual([
      {
        slug: 'gamardzhoba',
        title: 'Шаурма Гамарджоба',
        url: '/work/gamardzhoba/',
      },
      {
        slug: 'delavie',
        title: 'Delavie',
        url: '/work/delavie/',
      },
      {
        slug: 'local-landing',
        title: 'Local Landing',
        url: '/work/local-landing/',
      },
      {
        slug: 'empty-app',
        title: 'Empty App',
        url: '/work/empty-app/',
      },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('includes default extra sites such as likhtarychok.org and uniplayer.org and resolves their title', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === 'https://likhtarychok.org') {
        return new Response('<title>Ліхтарик — Сайт</title>', { status: 200 })
      }
      if (url === 'https://uniplayer.org') {
        return new Response('<title>UniPlayer — SoundCloud Client</title>', { status: 200 })
      }
      return new Response('', { status: 404 })
    })

    const sites = await discoverWorkSites({
      nginxConfigDir: path.join(tmpDir, 'missing-nginx'),
      staticWorkDirs: path.join(tmpDir, 'missing-static'),
      fetchImpl: fetchMock,
    })

    expect(sites).toEqual([
      {
        slug: 'likhtarychok',
        title: 'Ліхтарик',
        url: 'https://likhtarychok.org',
      },
      {
        slug: 'uniplayer',
        title: 'UniPlayer',
        url: 'https://uniplayer.org',
      },
    ])
  })

  it('serves GET /api/work with caching and ?refresh=1 bypass', async () => {
    let version = 1
    const fetchMock = vi.fn(async (url) => {
      if (url === 'http://127.0.0.1:3005/') {
        return new Response(`<title>Гамарджоба v${version}</title>`, { status: 200 })
      }
      return new Response('<title>Dé La Vie · Кав’ярня</title>', { status: 200 })
    })

    const server = createServer({
      nginxConfigDir: nginxDir,
      staticWorkDirs: staticDir1,
      extraSites: [],
      cacheTtlMs: 30_000,
      fetchImpl: fetchMock,
    })
    expect(server).toBeInstanceOf(http.Server)

    const invoke = (method, reqUrl) =>
      new Promise((resolve) => {
        const headers = {}
        let status = 200
        const chunks = []
        const res = {
          writeHead(code, hdrs = {}) {
            status = code
            for (const [k, v] of Object.entries(hdrs)) {
              headers[k.toLowerCase()] = v
            }
          },
          end(chunk = '') {
            if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
            const text = Buffer.concat(chunks).toString('utf8')
            resolve({
              status,
              headers: { get: (k) => headers[k.toLowerCase()] ?? null },
              json: () => JSON.parse(text),
            })
          },
        }
        server.emit('request', { method, url: reqUrl }, res)
      })

    const res1 = await invoke('GET', '/api/work')
    expect(res1.status).toBe(200)
    expect(res1.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(res1.headers.get('cache-control')).toBe('no-cache')
    const body1 = res1.json()
    expect(body1.sites[0].title).toBe('Гамарджоба v1')
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // Second call uses in-memory cache
    version = 2
    const res2 = await invoke('GET', '/api/work')
    const body2 = res2.json()
    expect(body2.sites[0].title).toBe('Гамарджоба v1')
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // ?refresh=1 bypasses cache
    const res3 = await invoke('GET', '/api/work?refresh=1')
    const body3 = res3.json()
    expect(body3.sites[0].title).toBe('Гамарджоба v2')
    expect(fetchMock).toHaveBeenCalledTimes(4)

    // Unknown path returns 404 and non-GET returns 405
    const res404 = await invoke('GET', '/unknown')
    expect(res404.status).toBe(404)
    const res405 = await invoke('POST', '/api/work')
    expect(res405.status).toBe(405)
  })
})
