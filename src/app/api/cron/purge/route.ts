import { timingSafeEqual } from "node:crypto"

import { NextResponse, type NextRequest } from "next/server"

import { env } from "@/lib/env"
import { activityService, driveService } from "@/server/files"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function authorized(request: NextRequest) {
  if (!env.CRON_SECRET) return false
  const given = Buffer.from(request.headers.get("authorization") ?? "")
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/**
 * Daily job (see vercel.json): permanently delete items trashed over 30 days
 * ago, and activity history older than 90 days.
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }
  try {
    const result = await driveService().purgeExpired()
    const activity = await activityService().purgeExpired()
    return NextResponse.json({ ok: true, ...result, activity })
  } catch (error) {
    console.error("[stratus] purge failed", error)
    return NextResponse.json({ ok: false, error: "Purge failed" }, { status: 500 })
  }
}
