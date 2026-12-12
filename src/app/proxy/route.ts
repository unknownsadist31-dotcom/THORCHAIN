import type { NextRequest, NextResponse } from 'next/server'
import { handleProxyRequest } from '@/lib/thorchain-proxy'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(req: NextRequest): Promise<NextResponse> {
  return handleProxyRequest(req, [])
}

export async function HEAD(req: NextRequest): Promise<NextResponse> {
  return handleProxyRequest(req, [])
}
