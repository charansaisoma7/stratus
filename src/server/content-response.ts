import "server-only"

import { contentTypeFor } from "@/lib/file-policy"
import { getExtension } from "@/lib/file-types"

import type { BlobRead, FileRecord } from "./adapters/types"
import { contentDisposition } from "./http-range"

export type Opened = { record: FileRecord } & ({ read: BlobRead } | { unsatisfiable: true })

export function textResponse(status: number, message: string, extra?: HeadersInit) {
  const headers = new Headers(extra)
  headers.set("Content-Type", "text/plain; charset=utf-8")
  headers.set("Cache-Control", "no-store")
  return new Response(message, { status, headers })
}

/**
 * Bytes of a stored file, locked down so it can never run script on this
 * origin: Content-Type from the extension allow-list, nosniff, and a
 * sandboxing CSP (except PDF, which Chrome won't render inside a sandbox).
 */
export function contentResponse(
  opened: Opened,
  options: { download: boolean; cacheControl: string; extraHeaders?: HeadersInit },
) {
  const { record } = opened
  const headers = new Headers(options.extraHeaders)
  headers.set("Content-Type", contentTypeFor(record.name))
  headers.set("Accept-Ranges", "bytes")
  headers.set("Cache-Control", options.cacheControl)
  headers.set("X-Content-Type-Options", "nosniff")
  headers.set(
    "Content-Disposition",
    contentDisposition(options.download ? "attachment" : "inline", record.name),
  )
  if (getExtension(record.name) !== "pdf") {
    headers.set(
      "Content-Security-Policy",
      "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    )
  }

  if ("unsatisfiable" in opened) {
    headers.set("Content-Range", `bytes */${record.size}`)
    return new Response(null, { status: 416, headers })
  }

  const { read } = opened
  headers.set("Content-Length", String(read.length))
  if (read.status === 206 && read.range) {
    headers.set("Content-Range", `bytes ${read.range.start}-${read.range.end}/${read.size}`)
  }
  return new Response(read.body, { status: read.status, headers })
}
