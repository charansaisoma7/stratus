import type { NextRequest } from "next/server"

import { contentResponse, textResponse } from "@/server/content-response"
import { fileService, shareService } from "@/server/files"
import { RATE_LIMITS, checkRateLimit } from "@/server/rate-limit"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const PRIVATE = {
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
}

function ipOf(request: NextRequest) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  )
}

/** Bytes behind a public link: no session, just a valid, unexpired, signed token. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const limit = checkRateLimit(`link-ip:${ipOf(request)}`, RATE_LIMITS.publicLinkPerIp)
  if (!limit.ok) {
    return textResponse(429, "Too many requests. Try again in a minute.", {
      ...PRIVATE,
      "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)),
    })
  }

  const { token } = await params
  try {
    const link = await shareService().resolveLink(token)
    if (link.status === "expired") return textResponse(410, "This link has expired.", PRIVATE)
    if (link.status === "missing") return textResponse(404, "This link doesn't work.", PRIVATE)
    const opened = await fileService().openRecord(link.file, request.headers.get("range"))
    return contentResponse(opened, {
      download: request.nextUrl.searchParams.get("download") === "1",
      // The link can be revoked at any moment, so nothing is kept downstream.
      cacheControl: "private, no-store",
      extraHeaders: PRIVATE,
    })
  } catch (error) {
    console.error("[stratus] public link content", error)
    return textResponse(502, "Storage is unreachable right now. Try again in a moment.", PRIVATE)
  }
}
