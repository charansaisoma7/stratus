import type { NextRequest } from "next/server"

import { DomainError } from "@/lib/result"
import { idSchema } from "@/lib/validation/files"
import { contentResponse, textResponse } from "@/server/content-response"
import { fileService } from "@/server/files"
import { getCurrentUser } from "@/server/session"

export const runtime = "nodejs"

/**
 * Streams a file the signed-in user owns or that was shared with them.
 * Supports Range (video seeking) and `?download=1` for an attachment.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!idSchema.safeParse(id).success) return textResponse(404, "Not found")

  const user = await getCurrentUser()
  if (!user) return textResponse(401, "Sign in to open this file.")

  try {
    const opened = await fileService().openContent(user, id, request.headers.get("range"))
    return contentResponse(opened, {
      download: request.nextUrl.searchParams.get("download") === "1",
      cacheControl: "private, max-age=300",
    })
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") {
      return textResponse(404, error.message)
    }
    console.error("[stratus] content route", error)
    return textResponse(502, "Storage is unreachable right now. Try again in a moment.")
  }
}
