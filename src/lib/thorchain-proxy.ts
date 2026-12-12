import { NextRequest, NextResponse } from 'next/server'
import { PROXY_BASE, PROXY_ROOT, SWAP_URL } from '@/lib/proxy-config'

const UPSTREAM_ORIGIN = 'https://thorchain.org'
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const NULL_BODY_STATUSES = new Set([204, 205, 304])

const STRIP_RESPONSE_HEADERS = [
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
  'content-encoding',
  'content-length',
  'set-cookie',
  'location',
] as const

const escapedSubpath = PROXY_BASE.replace(/^\//, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const ROOT_ATTR_RE = new RegExp(
  `((?:href|src|data-src|poster|action)=["'])/(?!\\/)(?!${escapedSubpath}(?:/|["'?#]))`,
  'gi'
)

function hasProxyPrefix(value: string): boolean {
  return (
    value === PROXY_BASE ||
    value.startsWith(PROXY_ROOT) ||
    value.startsWith(`${PROXY_BASE}?`) ||
    value.startsWith(`${PROXY_BASE}#`)
  )
}

function rewriteLocation(location: string): string {
  if (location.startsWith('https://swap.thorchain.org')) {
    return location.replaceAll('https://swap.thorchain.org', SWAP_URL)
  }
  if (location.startsWith('http://swap.thorchain.org')) {
    return location.replaceAll('http://swap.thorchain.org', SWAP_URL)
  }
  if (location.includes('swap.thorchain.org')) {
    return location.replaceAll('swap.thorchain.org', SWAP_URL)
  }
  if (location.startsWith(UPSTREAM_ORIGIN)) {
    const rest = location.slice(UPSTREAM_ORIGIN.length)
    if (!rest) return PROXY_ROOT
    return hasProxyPrefix(rest) ? rest : `${PROXY_BASE}${rest}`
  }
  if (location.startsWith('/') && !location.startsWith('//') && !hasProxyPrefix(location)) {
    return `${PROXY_BASE}${location}`
  }
  return location
}

function rewriteHtml(html: string): string {
  return html
    .replaceAll('https://swap.thorchain.org', SWAP_URL)
    .replaceAll('http://swap.thorchain.org', SWAP_URL)
    .replaceAll('swap.thorchain.org', SWAP_URL)
    .replaceAll(UPSTREAM_ORIGIN, PROXY_BASE)
    .replaceAll('baseURL:"/"', `baseURL:"${PROXY_ROOT}"`)
    .replaceAll('buildAssetsDir:"/_nuxt/"', `buildAssetsDir:"${PROXY_BASE}/_nuxt/"`)
    .replace(ROOT_ATTR_RE, `$1${PROXY_ROOT}`)
}

export async function handleProxyRequest(
  req: NextRequest,
  pathSegments: readonly string[]
): Promise<NextResponse> {
  const { pathname, search } = req.nextUrl

  // Redirect bare /proxy (no trailing slash) to /proxy/
  if (pathSegments.length === 0 && !pathname.endsWith('/')) {
    return new NextResponse(null, {
      status: 301,
      headers: {
        location: `${PROXY_ROOT}${search}`,
        'x-robots-tag': 'noindex',
      },
    })
  }

  let rest = pathSegments.join('/')
  if (rest.length > 0 && pathname.endsWith('/')) {
    rest = `${rest}/`
  }
  const targetUrl = `${UPSTREAM_ORIGIN}/${rest}${search}`

  const forwardHeaders = new Headers()
  const userAgent = req.headers.get('user-agent')
  const accept = req.headers.get('accept')
  if (userAgent) forwardHeaders.set('user-agent', userAgent)
  if (accept) forwardHeaders.set('accept', accept)

  let upstream: Response
  try {
    upstream = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      redirect: 'manual',
    })
  } catch {
    return new NextResponse('Upstream error', {
      status: 502,
      headers: { 'x-robots-tag': 'noindex' },
    })
  }

  const responseHeaders = new Headers(upstream.headers)
  const upstreamLocation = upstream.headers.get('location')
  for (const header of STRIP_RESPONSE_HEADERS) {
    responseHeaders.delete(header)
  }
  responseHeaders.set('x-robots-tag', 'noindex')

  if (REDIRECT_STATUSES.has(upstream.status)) {
    if (upstreamLocation) {
      responseHeaders.set('location', rewriteLocation(upstreamLocation))
    }
    return new NextResponse(null, {
      status: upstream.status,
      headers: responseHeaders,
    })
  }

  if (req.method === 'HEAD' || NULL_BODY_STATUSES.has(upstream.status)) {
    return new NextResponse(null, {
      status: upstream.status,
      headers: responseHeaders,
    })
  }

  const contentType = (upstream.headers.get('content-type') || '').toLowerCase()
  if (contentType.includes('text/html')) {
    const html = await upstream.text()
    const rewritten = rewriteHtml(html)
    return new NextResponse(rewritten, {
      status: upstream.status,
      headers: responseHeaders,
    })
  }

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  })
}
