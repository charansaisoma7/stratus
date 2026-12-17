/**
 * Upload policy shared by client (early feedback) and server (enforcement):
 * which extensions are allowed, how names are sanitized, and which
 * Content-Type a stored file is served with. The server never trusts the
 * browser-reported MIME type; it derives it from the allow-listed extension.
 */
import { getExtension } from "./file-types"

const CONTENT_TYPES: Record<string, string> = {
  // documents
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  rtf: "application/rtf",
  odt: "application/vnd.oasis.opendocument.text",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odp: "application/vnd.oasis.opendocument.presentation",
  json: "application/json; charset=utf-8",
  // images
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
  heic: "image/heic",
  bmp: "image/bmp",
  // media
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  aac: "audio/aac",
  // other
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  tar: "application/x-tar",
  gz: "application/gzip",
}

export const ALLOWED_EXTENSIONS = Object.keys(CONTENT_TYPES)

/** Value for <input accept>. */
export const ACCEPT_ATTRIBUTE = ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(",")

export function isAllowedExtension(ext: string) {
  return Object.hasOwn(CONTENT_TYPES, ext.toLowerCase())
}

export function contentTypeFor(filename: string): string {
  return CONTENT_TYPES[getExtension(filename)] ?? "application/octet-stream"
}

/**
 * Types that can carry script when rendered as a document (SVG). They are
 * served with a sandboxing CSP so opening them directly can't run code on
 * our origin.
 */
export function needsSandbox(filename: string) {
  return getExtension(filename) === "svg"
}

export const MAX_NAME_LENGTH = 180

/**
 * Make a user-supplied filename safe to store and display:
 * drops directory parts, control and reserved characters, collapses
 * whitespace, trims dots/spaces, and caps the length while keeping the
 * extension. Returns "" when nothing usable is left.
 */
export function sanitizeFilename(input: string): string {
  const base = input.split(/[\\/]/).pop() ?? ""
  let name = base
    .normalize("NFC")
    // Whitespace (tabs, newlines) becomes a space before other control characters go.
    .replace(/\s+/g, " ")
    .replace(/[\p{C}]/gu, "")
    .replace(/[<>:"|?*]/g, "")
    .replace(/ {2,}/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "")

  if (name.length > MAX_NAME_LENGTH) {
    const ext = getExtension(name)
    const suffix = ext ? `.${ext}` : ""
    name = name.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd() + suffix
  }
  return name
}

/** Rename keeps the original extension so a file can't change type. */
export function buildRenamedFilename(newBase: string, originalName: string): string {
  const ext = getExtension(originalName)
  const cleanBase = sanitizeFilename(newBase).replace(new RegExp(`\\.${ext}$`, "i"), "")
  if (!cleanBase) return ""
  return sanitizeFilename(ext ? `${cleanBase}.${ext}` : cleanBase)
}

export function splitFilename(name: string): { base: string; ext: string } {
  const ext = getExtension(name)
  return { base: ext ? name.slice(0, -(ext.length + 1)) : name, ext }
}

export type UploadCheck = { ok: true; name: string } | { ok: false; reason: string }

/** Validate name, type and size before any bytes move. */
export function checkUpload(file: { name: string; size: number }, maxBytes: number): UploadCheck {
  const name = sanitizeFilename(file.name)
  if (!name) return { ok: false, reason: "This file has no usable name." }
  const ext = getExtension(name)
  if (!ext || !isAllowedExtension(ext)) {
    return {
      ok: false,
      reason: `${ext ? `.${ext}` : "Files without an extension"} can't be uploaded.`,
    }
  }
  if (file.size <= 0) return { ok: false, reason: "This file is empty." }
  if (file.size > maxBytes) {
    return { ok: false, reason: `Files can be up to ${Math.round(maxBytes / 1024 ** 2)} MB.` }
  }
  return { ok: true, name }
}

export const MAX_FOLDER_NAME_LENGTH = 120

/** Folder names follow file-name rules, minus extension handling. */
export function sanitizeFolderName(input: string): string {
  return input
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(/[\p{C}]/gu, "")
    .replace(/[\\/<>:"|?*]/g, "")
    .replace(/ {2,}/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, MAX_FOLDER_NAME_LENGTH)
    .trimEnd()
}
