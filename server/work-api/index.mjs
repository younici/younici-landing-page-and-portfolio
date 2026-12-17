import http from 'node:http'
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const DEFAULT_PORT = 3010
const DEFAULT_HOST = '127.0.0.1'
const DEFAULT_NGINX_CONFIG_DIR = '/etc/nginx/sites-enabled'
const DEFAULT_STATIC_WORK_DIRS = '/var/www/younici.com/work,/work'
const DEFAULT_CACHE_TTL_MS = 30_000
const FETCH_TIMEOUT_MS = 2500
const DEFAULT_EXTRA_SITES = [
  {
    slug: 'likhtarychok',
    url: 'https://likhtarychok.org',
    proxyPass: 'https://likhtarychok.org',
    aliasPath: null,
    rootPath: null,
    indexPath: null,
  },
  {
    slug: 'uniplayer',
    url: 'https://uniplayer.org',
    proxyPass: 'https://uniplayer.org',
    aliasPath: null,
    rootPath: null,
    indexPath: null,
  },
]

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  middot: '·',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
}

/**
 * Decode common named and numeric HTML entities in a single pass.
 */
export function decodeHtmlEntities(input) {
  if (typeof input !== 'string' || !input) return ''
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, body) => {
    if (body[0] === '#') {
      const isHex = body[1] === 'x' || body[1] === 'X'
      const code = parseInt(isHex ? body.slice(2) : body.slice(1), isHex ? 16 : 10)
      if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return full
      try {
        return String.fromCodePoint(code)
      } catch {
        return full
      }
    }
    const mapped = NAMED_ENTITIES[body.toLowerCase()]
    return mapped !== undefined ? mapped : full
  })
}

/**
 * Convert a URL slug (`foo-bar`) into a title-cased fallback (`Foo Bar`).
 */
export function prettifySlug(slug) {
  if (!slug || typeof slug !== 'string') return ''
  const words = slug
    .split(/[-_]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  return words.join(' ') || slug
}

/**
 * Extract, decode, and trim a human-readable site title from HTML `<title>`.
 * Falls back to a prettified slug when HTML or `<title>` is missing.
 */
export function extractSiteTitle(html, slug = '') {
  if (typeof html === 'string') {
    const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    if (match) {
      const raw = decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim()
      if (raw) {
        const parts = raw.split(/\s+(?:—|·|\||–)\s+/)
        const primary = parts[0]?.trim()
        return primary || raw
      }
    }
  }
  return prettifySlug(slug)
}

/**
 * Strip `#` comments outside quoted strings so active directives remain intact.
 */
function stripNginxComments(content) {
  const out = []
  let inSingle = false
  let inDouble = false
  let inComment = false

  for (let i = 0; i < content.length; i++) {
    const ch = content[i]
    const prev = i > 0 ? content[i - 1] : ''

    if (inComment) {
      if (ch === '\n') {
        inComment = false
        out.push('\n')
      }
      continue
    }

    if (ch === "'" && !inDouble && prev !== '\\') {
      inSingle = !inSingle
    } else if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble
    } else if (ch === '#' && !inSingle && !inDouble) {
      inComment = true
      continue
    }

    out.push(ch)
  }

  return out.join('')
}

/**
 * Find the matching closing `}` index for a block starting at `openBraceIdx`.
 */
function findClosingBrace(text, openBraceIdx) {
  let depth = 0
  let inSingle = false
  let inDouble = false

  for (let i = openBraceIdx; i < text.length; i++) {
    const ch = text[i]
    const prev = i > 0 ? text[i - 1] : ''

    if (ch === "'" && !inDouble && prev !== '\\') {
      inSingle = !inSingle
      continue
    }
    if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble
      continue
    }
    if (inSingle || inDouble) continue

    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return i
    }
  }

  return -1
}

function cleanDirectiveValue(raw) {
  return raw.trim().replace(/^['"]|['"]$/g, '')
}

/**
 * Parse active `location` blocks matching `/work/<slug>` (ignoring nested subpaths).
 */
export function parseNginxWorkLocations(configText) {
  if (typeof configText !== 'string' || !configText.trim()) return []

  const cleaned = stripNginxComments(configText)
  const locationRe = /(?:^|[;\s{}])location\s+(?:(\^~|=|~\*|~)\s+)?([^\s{]+)\s*\{/g
  const results = []
  const seen = new Map()

  let match
  while ((match = locationRe.exec(cleaned)) !== null) {
    const modifier = match[1] || ''
    const rawPath = match[2]
    const openBraceIdx = locationRe.lastIndex - 1
    const closeBraceIdx = findClosingBrace(cleaned, openBraceIdx)

    if (closeBraceIdx === -1) continue
    locationRe.lastIndex = closeBraceIdx

    // Skip regex locations (`~`, `~*`) and match exact `/work/<slug>` or `/work/<slug>/`
    if (modifier === '~' || modifier === '~*') continue

    const pathMatch = rawPath.match(/^\/work\/([A-Za-z0-9._-]+)\/?$/)
    if (!pathMatch) continue

    const slug = pathMatch[1]
    const body = cleaned.slice(openBraceIdx + 1, closeBraceIdx)

    const proxyMatch = body.match(/(?:^|[;\s])proxy_pass\s+([^;]+);/)
    const aliasMatch = body.match(/(?:^|[;\s])alias\s+([^;]+);/)
    const rootMatch = body.match(/(?:^|[;\s])root\s+([^;]+);/)

    const proxyPass = proxyMatch ? cleanDirectiveValue(proxyMatch[1]) : null
    const aliasPath = aliasMatch ? cleanDirectiveValue(aliasMatch[1]) : null
    const rootPath = rootMatch ? cleanDirectiveValue(rootMatch[1]) : null

    let indexPath = null
    if (aliasPath) {
      indexPath = path.join(aliasPath, 'index.html')
    } else if (rootPath) {
      indexPath = path.join(rootPath, 'work', slug, 'index.html')
    }

    const entry = {
      slug,
      url: `/work/${slug}/`,
      proxyPass,
      aliasPath,
      rootPath,
      indexPath,
    }

    if (seen.has(slug)) {
      const prev = seen.get(slug)
      seen.set(slug, {
        ...prev,
        proxyPass: prev.proxyPass || entry.proxyPass,
        aliasPath: prev.aliasPath || entry.aliasPath,
        rootPath: prev.rootPath || entry.rootPath,
        indexPath: prev.indexPath || entry.indexPath,
      })
    } else {
      seen.set(slug, entry)
      results.push(slug)
    }
  }

  return results.map((slug) => seen.get(slug))
}

async function safeReadDir(dirPath) {
  try {
    return await readdir(dirPath, { withFileTypes: true })
  } catch {
    return []
  }
}

async function isRegularFile(filePath) {
  try {
    const info = await stat(filePath)
    return info.isFile()
  } catch {
    return false
  }
}

async function isDirectory(dirPath) {
  try {
    const info = await stat(dirPath)
    return info.isDirectory()
  } catch {
    return false
  }
}

async function scanNginxDir(nginxConfigDir) {
  if (!nginxConfigDir) return []
  const entries = await safeReadDir(nginxConfigDir)
  const discovered = []

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const fullPath = path.join(nginxConfigDir, entry.name)
    if (!(await isRegularFile(fullPath))) continue
    try {
      const content = await readFile(fullPath, 'utf8')
      discovered.push(...parseNginxWorkLocations(content))
    } catch {
      /* ignore unreadable config file */
    }
  }

  return discovered
}

async function scanStaticWorkDirs(staticWorkDirs) {
  const dirs = Array.isArray(staticWorkDirs)
    ? staticWorkDirs
    : String(staticWorkDirs || '')
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean)

  const discovered = []

  for (const baseDir of dirs) {
    const entries = await safeReadDir(baseDir)
    const sorted = [...entries].sort((a, b) => a.name.localeCompare(b.name))

    for (const entry of sorted) {
      if (entry.name.startsWith('.')) continue
      const subDir = path.join(baseDir, entry.name)
      if (!(await isDirectory(subDir))) continue

      const candidateIndex = path.join(subDir, 'index.html')
      const hasIndex = await isRegularFile(candidateIndex)
      discovered.push({
        slug: entry.name,
        url: `/work/${entry.name}/`,
        proxyPass: null,
        aliasPath: null,
        rootPath: null,
        indexPath: hasIndex ? candidateIndex : null,
      })
    }
  }

  return discovered
}

async function resolveSiteTitle(site, fetchImpl) {
  if (site.proxyPass) {
    try {
      const res = await fetchImpl(site.proxyPass, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { Accept: 'text/html,application/xhtml+xml' },
      })
      if (res.ok) {
        const html = await res.text()
        const title = extractSiteTitle(html, site.slug)
        if (title) return title
      }
    } catch {
      /* fall through to static index or slug fallback */
    }
  }

  if (site.indexPath) {
    try {
      const html = await readFile(site.indexPath, 'utf8')
      return extractSiteTitle(html, site.slug)
    } catch {
      /* fall through to slug fallback */
    }
  }

  return prettifySlug(site.slug)
}

/**
 * Discover all `/work/<slug>` sites from nginx configs and static directories,
 * deduplicate by slug, and resolve human-readable titles.
 */
export async function discoverWorkSites(options = {}) {
  const nginxConfigDir =
    options.nginxConfigDir ?? process.env.NGINX_CONFIG_DIR ?? DEFAULT_NGINX_CONFIG_DIR
  const staticWorkDirs =
    options.staticWorkDirs ?? process.env.STATIC_WORK_DIRS ?? DEFAULT_STATIC_WORK_DIRS
  const extraSites = options.extraSites ?? DEFAULT_EXTRA_SITES
  const fetchImpl = options.fetchImpl ?? globalThis.fetch

  const [nginxSites, staticSites] = await Promise.all([
    scanNginxDir(nginxConfigDir),
    scanStaticWorkDirs(staticWorkDirs),
  ])

  const merged = new Map()
  for (const site of [...nginxSites, ...staticSites, ...extraSites]) {
    if (!merged.has(site.slug)) {
      merged.set(site.slug, site)
    } else {
      const existing = merged.get(site.slug)
      merged.set(site.slug, {
        ...existing,
        proxyPass: existing.proxyPass || site.proxyPass,
        aliasPath: existing.aliasPath || site.aliasPath,
        rootPath: existing.rootPath || site.rootPath,
        indexPath: existing.indexPath || site.indexPath,
      })
    }
  }

  const sites = await Promise.all(
    Array.from(merged.values()).map(async (site) => ({
      slug: site.slug,
      title: await resolveSiteTitle(site, fetchImpl),
      url: site.url,
    })),
  )

  return sites
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    ...extraHeaders,
  })
  res.end(body)
}

/**
 * Create the Node HTTP server exposing `GET /api/work`.
 */
export function createServer(options = {}) {
  const rawTtl = options.cacheTtlMs ?? process.env.CACHE_TTL_MS ?? DEFAULT_CACHE_TTL_MS
  const cacheTtlMs = Number.isFinite(Number(rawTtl)) ? Number(rawTtl) : DEFAULT_CACHE_TTL_MS

  let cache = null
  let inFlight = null

  async function getSites(forceRefresh) {
    const now = Date.now()
    if (!forceRefresh && cache && cacheTtlMs > 0 && now - cache.at < cacheTtlMs) {
      return cache.sites
    }

    if (!inFlight || forceRefresh) {
      inFlight = discoverWorkSites(options)
        .then((sites) => {
          cache = { at: Date.now(), sites }
          return sites
        })
        .finally(() => {
          inFlight = null
        })
    }

    return inFlight
  }

  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
    const pathname = reqUrl.pathname

    if (pathname !== '/api/work' && pathname !== '/api/work/') {
      sendJson(res, 404, { error: 'Not found' })
      return
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return
    }

    try {
      const refresh = reqUrl.searchParams.get('refresh') === '1'
      const sites = await getSites(refresh)
      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-cache',
        })
        res.end()
        return
      }
      sendJson(res, 200, { sites })
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Internal server error' })
    }
  })
}

const isDirectMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

const isPm2Main =
  typeof process !== 'undefined' &&
  process.env.pm_id !== undefined &&
  !process.env.VITEST

if (isDirectMain || isPm2Main) {
  const port = Number(process.env.PORT || DEFAULT_PORT)
  const host = process.env.HOST || DEFAULT_HOST
  const server = createServer()
  server.listen(port, host, () => {
    console.log(`work-api listening on http://${host}:${port}`)
  })
}
