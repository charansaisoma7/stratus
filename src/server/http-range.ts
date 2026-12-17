import type { ByteRange } from "./adapters/types"

/**
 * Parse a single-range `Range: bytes=...` header against an object size.
 * Returns undefined for "no range" (serve everything), "unsatisfiable" when
 * the range can't be served (416), or the resolved inclusive range.
 * Multi-range requests are answered with the full body, which RFC 9110 allows.
 */
export function parseRange(
  header: string | null | undefined,
  size: number,
): ByteRange | "unsatisfiable" | undefined {
  if (!header) return undefined
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return undefined
  const [, startRaw, endRaw] = match
  if (!startRaw && !endRaw) return undefined
  if (size === 0) return "unsatisfiable"

  if (!startRaw) {
    // Suffix range: the last N bytes.
    const suffix = Number(endRaw)
    if (suffix === 0) return "unsatisfiable"
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }

  const start = Number(startRaw)
  const end = endRaw ? Math.min(Number(endRaw), size - 1) : size - 1
  if (start >= size || start > end) return "unsatisfiable"
  return { start, end }
}

/** RFC 6266 Content-Disposition with an ASCII fallback and UTF-8 filename*. */
export function contentDisposition(type: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}
