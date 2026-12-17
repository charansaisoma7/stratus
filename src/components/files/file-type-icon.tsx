import {
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
  type LucideIcon,
} from "lucide-react"

import { CATEGORY_META, getCategory, getExtension } from "@/lib/file-types"
import { cn } from "@/lib/utils"

const BY_EXTENSION: Record<string, LucideIcon> = {
  pdf: FileText,
  doc: FileText,
  docx: FileText,
  txt: FileText,
  md: FileText,
  rtf: FileText,
  odt: FileText,
  xls: FileSpreadsheet,
  xlsx: FileSpreadsheet,
  csv: FileSpreadsheet,
  ods: FileSpreadsheet,
  ppt: Presentation,
  pptx: Presentation,
  odp: Presentation,
  json: FileCode,
  zip: FileArchive,
  rar: FileArchive,
  "7z": FileArchive,
  tar: FileArchive,
  gz: FileArchive,
}

const BY_CATEGORY_PREVIEW: Record<string, LucideIcon> = {
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
}

const AUDIO = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac"])

export function fileIconFor(name: string): LucideIcon {
  const ext = getExtension(name)
  if (BY_EXTENSION[ext]) return BY_EXTENSION[ext]
  const category = getCategory(name)
  if (category === "image") return BY_CATEGORY_PREVIEW.image!
  if (category === "media")
    return AUDIO.has(ext) ? BY_CATEGORY_PREVIEW.audio! : BY_CATEGORY_PREVIEW.video!
  return File
}

/** Tinted icon tile in the file's category color. */
export function FileTypeIcon({
  name,
  className,
  iconClassName,
}: {
  name: string
  className?: string
  iconClassName?: string
}) {
  const Icon = fileIconFor(name)
  const color = CATEGORY_META[getCategory(name)].colorVar
  return (
    <span
      aria-hidden
      className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", className)}
      style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}
    >
      <Icon className={cn("size-5", iconClassName)} />
    </span>
  )
}
