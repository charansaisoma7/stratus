import { NextResponse, type NextRequest } from "next/server"

import { env } from "@/lib/env"
import { DomainError, toResultError } from "@/lib/result"
import { fileService } from "@/server/files"
import { getCurrentUser } from "@/server/session"

export const runtime = "nodejs"

const STATUS: Record<string, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  QUOTA_EXCEEDED: 413,
}

/** Read at most `limit` bytes; refuse anything larger without buffering it all. */
async function readLimited(request: NextRequest, limit: number): Promise<Uint8Array> {
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > limit) {
      await reader.cancel()
      throw new DomainError("VALIDATION", `Files can be up to ${Math.round(limit / 1024 ** 2)} MB.`)
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

/**
 * Receives bytes for the "server" upload strategy (demo mode). The body is the
 * raw file; `x-upload-intent` carries the signed intent from createUploadAction.
 * Requiring a custom header means a cross-site form can't post here.
 */
export async function PUT(request: NextRequest) {
  const intent = request.headers.get("x-upload-intent")
  if (!intent) {
    return NextResponse.json(
      { ok: false, error: { message: "Missing upload intent." } },
      { status: 400 },
    )
  }
  const origin = request.headers.get("origin")
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json(
      { ok: false, error: { message: "Cross-site upload refused." } },
      { status: 403 },
    )
  }

  const user = await getCurrentUser()
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { message: "Sign in to upload." } },
      { status: 401 },
    )
  }

  try {
    const declared = Number(request.headers.get("content-length") ?? 0)
    if (declared > env.MAX_UPLOAD_BYTES) {
      throw new DomainError(
        "VALIDATION",
        `Files can be up to ${Math.round(env.MAX_UPLOAD_BYTES / 1024 ** 2)} MB.`,
      )
    }
    const bytes = await readLimited(request, env.MAX_UPLOAD_BYTES)
    await fileService().receiveBytes(user, intent, bytes)
    return NextResponse.json({ ok: true })
  } catch (error) {
    const result = toResultError(error)
    const code = result.ok ? "INTERNAL" : result.error.code
    return NextResponse.json(result, { status: STATUS[code] ?? 500 })
  }
}
