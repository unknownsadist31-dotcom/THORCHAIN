import type { NextRequest, NextResponse } from 'next/server'
import { handleProxyRequest } from '@/lib/thorchain-proxy'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export type ProxyRouteContext = {
  params: Promise<{ path: string[] }>
}

export async function GET(req: NextRequest, context: ProxyRouteContext): Promise<NextResponse> {
  const { path } = await context.params
  return handleProxyRequest(req, path)
}

export async function HEAD(req: NextRequest, context: ProxyRouteContext): Promise<NextResponse> {
  const { path } = await context.params
  return handleProxyRequest(req, path)
}
