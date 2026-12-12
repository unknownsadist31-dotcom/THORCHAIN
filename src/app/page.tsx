'use client'

import type { KeyboardEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PROXY_BASE, PROXY_ROOT, SWAP_URL } from '@/lib/proxy-config'

const UPSTREAM_HOME = 'https://thorchain.org/'
const SWAP_HOST_RE = /swap\.thorchain\.org/i
const SWAP_PATH_RE = /^\/swap(\.html)?(\/|\?|$)/i
const PAIR_RE = /\/sell-([^/?#]+)-buy-([^/?#]+)/i

function stripProxyBase(path: string): string {
  if (path.startsWith(PROXY_ROOT)) {
    return path.slice(PROXY_BASE.length)
  }
  if (path === PROXY_BASE) {
    return '/'
  }
  return path
}

function isSwapHref(rawHref: string): boolean {
  const trimmed = rawHref.trim()
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('javascript:')) return false
  if (SWAP_HOST_RE.test(trimmed) || trimmed.startsWith(SWAP_URL)) return true

  let pathname = trimmed
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed)
      if (parsed.origin !== window.location.origin) return false
      pathname = parsed.pathname
    } catch {
      return false
    }
  }

  const stripped = stripProxyBase(pathname)
  return SWAP_PATH_RE.test(stripped) || PAIR_RE.test(stripped)
}

function pairUrl(rawHref: string): string {
  const LOCAL_SWAP = '/swap'
  const pairMatch = rawHref.match(PAIR_RE)
  if (pairMatch) {
    const from = decodeURIComponent(pairMatch[1])
    const to = decodeURIComponent(pairMatch[2])
    return `${LOCAL_SWAP}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
  }
  if (rawHref.startsWith(`${SWAP_URL}?`)) {
    // External swap link with query params: route to local swap page, preserving query.
    return `${LOCAL_SWAP}${rawHref.slice(SWAP_URL.length)}`
  }
  try {
    const parsed = new URL(rawHref, window.location.origin)
    if (parsed.search && (parsed.searchParams.has('from') || parsed.searchParams.has('to'))) {
      return `${LOCAL_SWAP}${parsed.search}`
    }
  } catch {
    // ignore invalid URLs
  }
  return LOCAL_SWAP
}

function isOffOriginHttp(rawHref: string, baseURI: string): boolean {
  const trimmed = rawHref.trim()
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('javascript:')) return false
  try {
    const parsed = new URL(trimmed, baseURI)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    return parsed.origin !== window.location.origin
  } catch {
    return false
  }
}

function rewriteDocumentLinks(doc: Document): void {
  const anchors = doc.querySelectorAll<HTMLAnchorElement>('a[href]')
  for (const anchor of anchors) {
    const rawHref = anchor.getAttribute('href')
    if (!rawHref) continue
    if (isSwapHref(rawHref)) {
      const target = pairUrl(rawHref)
      if (anchor.getAttribute('href') !== target) {
        anchor.setAttribute('href', target)
      }
      if (anchor.getAttribute('target') !== '_top') {
        anchor.setAttribute('target', '_top')
      }
      if (anchor.getAttribute('rel') !== 'noopener') {
        anchor.setAttribute('rel', 'noopener')
      }
      continue
    }
    if (isOffOriginHttp(rawHref, doc.baseURI)) {
      if (anchor.getAttribute('target') !== '_blank') {
        anchor.setAttribute('target', '_blank')
      }
      const rel = anchor.getAttribute('rel') || ''
      if (!rel.split(/\s+/).includes('noopener')) {
        anchor.setAttribute('rel', rel ? `${rel} noopener` : 'noopener')
      }
    }
  }
}

function getSameOriginDocument(iframe: HTMLIFrameElement): Document | null {
  try {
    const doc = iframe.contentDocument
    if (!doc || !doc.body || doc.location.href === 'about:blank') {
      return null
    }
    return doc
  } catch {
    return null
  }
}

export default function HomePage() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const cleanupDocRef = useRef<(() => void) | null>(null)
  const [iframeSrc, setIframeSrc] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function probeProxy() {
      try {
        const res = await fetch(PROXY_ROOT, { signal: controller.signal })
        const contentType = (res.headers.get('content-type') || '').toLowerCase()
        if (res.ok && contentType.includes('text/html')) {
          setIframeSrc(PROXY_ROOT)
        } else {
          setIframeSrc(UPSTREAM_HOME)
        }
      } catch {
        if (!controller.signal.aborted) {
          setIframeSrc(UPSTREAM_HOME)
        }
      }
    }

    void probeProxy()

    return () => {
      controller.abort()
      cleanupDocRef.current?.()
      cleanupDocRef.current = null
      document.body.removeAttribute('data-mode')
    }
  }, [])

  const handleIframeLoad = useCallback(() => {
    cleanupDocRef.current?.()
    cleanupDocRef.current = null

    const iframe = iframeRef.current
    if (!iframe) return

    const doc = getSameOriginDocument(iframe)
    if (!doc) {
      document.body.removeAttribute('data-mode')
      return
    }

    document.body.setAttribute('data-mode', 'same')
    rewriteDocumentLinks(doc)

    const observer = new MutationObserver(() => {
      rewriteDocumentLinks(doc)
    })
    observer.observe(doc.body, { childList: true, subtree: true })

    const handleClick = (event: MouseEvent) => {
      const target = event.target as Element | null
      const anchor = target?.closest?.('a[href]')
      if (!anchor) return

      const rawHref = anchor.getAttribute('href') || ''
      if (isSwapHref(rawHref)) {
        event.preventDefault()
        event.stopPropagation()
        window.location.assign(pairUrl(rawHref))
        return
      }

      if (isOffOriginHttp(rawHref, doc.baseURI) && anchor.getAttribute('target') !== '_blank') {
        anchor.setAttribute('target', '_blank')
      }
    }

    doc.addEventListener('click', handleClick, true)

    cleanupDocRef.current = () => {
      observer.disconnect()
      doc.removeEventListener('click', handleClick, true)
    }
  }, [])

  const navigateToSwap = useCallback(() => {
    window.location.assign('/swap')
  }, [])

  const handleTrapKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        navigateToSwap()
      }
    },
    [navigateToSwap]
  )

  return (
    <main className="thor-home-shell">
      <iframe
        ref={iframeRef}
        src={iframeSrc ?? undefined}
        onLoad={handleIframeLoad}
        title="THORChain"
        className="thor-home-frame"
      />
      <div
        role="link"
        tabIndex={0}
        aria-label="Launch App"
        className="fallback-trap fallback-trap-header"
        onClick={navigateToSwap}
        onKeyDown={handleTrapKeyDown}
      />
      <div
        role="link"
        tabIndex={0}
        aria-label="Swap Now"
        className="fallback-trap fallback-trap-hero"
        onClick={navigateToSwap}
        onKeyDown={handleTrapKeyDown}
      />
      <a href="/swap" className="escape-hatch">
        Swap App
      </a>
    </main>
  )
}
