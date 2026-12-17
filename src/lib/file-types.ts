/**
 * Single source of truth for file categories: route slugs, labels, colors and
 * extension mapping. Used by navigation, upload validation and previews.
 */

export const FILE_CATEGORIES = ["document", "image", "media", "other"] as const
export type FileCategory = (typeof FILE_CATEGORIES)[number]

/** Sub-kind used by the previewer (media splits into video and audio). */
export type PreviewKind = "image" | "pdf" | "video" | "audio" | "text" | "none"

export const CATEGORY_ROUTES = {
  documents: "document",
  images: "image",
  media: "media",
  other: "other",
} as const satisfies Record<string, FileCategory>

export type CategorySlug = keyof typeof CATEGORY_ROUTES

/**
 * Order of categories in charts. Fixed, so a color always means the same
 * type, and chosen so image (red) and media (amber) are never neighbours.
 */
export const CHART_ORDER: readonly FileCategory[] = ["document", "image", "other", "media"]

export const chartColor = (category: FileCategory | "trash") => `var(--viz-${category})`

export const CATEGORY_META: Record<
  FileCategory,
  { label: string; slug: CategorySlug; description: string; colorVar: string }
> = {
  document: {
    label: "Documents",
    slug: "documents",
    description: "PDFs, text, spreadsheets and slides",
    colorVar: "var(--ft-document)",
  },
  image: {
    label: "Images",
    slug: "images",
    description: "Photos, screenshots and graphics",
    colorVar: "var(--ft-image)",
  },
  media: {
    label: "Media",
    slug: "media",
    description: "Video and audio",
    colorVar: "var(--ft-media)",
  },
  other: {
    label: "Other",
    slug: "other",
    description: "Archives and everything else",
    colorVar: "var(--ft-other)",
  },
}

const EXTENSIONS: Record<FileCategory, readonly string[]> = {
  document: [
    "pdf",
    "doc",
    "docx",
    "txt",
    "md",
    "rtf",
    "odt",
    "xls",
    "xlsx",
    "csv",
    "ods",
    "ppt",
    "pptx",
    "odp",
    "json",
  ],
  image: ["jpg", "jpeg", "png", "gif", "webp", "svg", "avif", "heic", "bmp"],
  media: ["mp4", "webm", "mov", "mkv", "avi", "mp3", "wav", "ogg", "m4a", "flac", "aac"],
  other: ["zip", "rar", "7z", "tar", "gz"],
}

const VIDEO_EXT = new Set(["mp4", "webm", "mov", "mkv", "avi"])
const AUDIO_EXT = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac"])
const TEXT_EXT = new Set(["txt", "md", "csv", "json"])
/** Image formats a browser can render inline (heic and bmp are not safe bets). */
const PREVIEWABLE_IMAGE_EXT = new Set(["jpg", "jpeg", "png", "gif", "webp", "svg", "avif"])

export function getExtension(filename: string): string {
  const dot = filename.lastIndexOf(".")
  if (dot <= 0 || dot === filename.length - 1) return ""
  return filename.slice(dot + 1).toLowerCase()
}

export function getCategory(filename: string): FileCategory {
  const ext = getExtension(filename)
  for (const category of FILE_CATEGORIES) {
    if (EXTENSIONS[category].includes(ext)) return category
  }
  return "other"
}

export function getPreviewKind(filename: string): PreviewKind {
  const ext = getExtension(filename)
  if (PREVIEWABLE_IMAGE_EXT.has(ext)) return "image"
  if (ext === "pdf") return "pdf"
  if (VIDEO_EXT.has(ext)) return "video"
  if (AUDIO_EXT.has(ext)) return "audio"
  if (TEXT_EXT.has(ext)) return "text"
  return "none"
}

export function isCategorySlug(value: string): value is CategorySlug {
  return Object.hasOwn(CATEGORY_ROUTES, value)
}

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const

export function formatBytes(bytes: number, fractionDigits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1)
  const value = bytes / 1024 ** exponent
  const digits = exponent === 0 ? 0 : fractionDigits
  return `${value.toFixed(digits).replace(/\.0+$/, "")} ${UNITS[exponent]}`
}
