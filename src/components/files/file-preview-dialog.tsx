"use client"

import { ChevronLeft, ChevronRight, Download, Info } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { formatBytes } from "@/lib/file-types"
import { formatDateTime } from "@/lib/format"
import { contentUrl } from "@/lib/routes"
import type { FileItem } from "@/types/domain"

import { FilePreview } from "./file-preview"
import { FileTypeIcon } from "./file-type-icon"

export function FilePreviewDialog({
  files,
  index,
  onIndexChange,
  onShowDetails,
}: {
  files: FileItem[]
  index: number | null
  onIndexChange: (index: number | null) => void
  onShowDetails: (file: FileItem) => void
}) {
  const file = index === null ? undefined : files[index]
  const hasPrev = index !== null && index > 0
  const hasNext = index !== null && index < files.length - 1

  return (
    <Dialog open={!!file} onOpenChange={(open) => !open && onIndexChange(null)}>
      {file && (
        <DialogContent
          className="w-[min(64rem,calc(100vw-2rem))] max-w-none gap-4 sm:max-w-none"
          onKeyDown={(event) => {
            const target = event.target as HTMLElement
            if (target.closest("video, audio")) return
            if (event.key === "ArrowLeft" && hasPrev) onIndexChange(index! - 1)
            if (event.key === "ArrowRight" && hasNext) onIndexChange(index! + 1)
          }}
        >
          <div className="flex min-w-0 items-start gap-3 pr-8">
            <FileTypeIcon name={file.name} />
            <div className="min-w-0 flex-1">
              <DialogTitle className="truncate font-sans text-base">{file.name}</DialogTitle>
              <DialogDescription className="tabular-nums">
                {formatBytes(file.size)}, uploaded {formatDateTime(file.createdAt)}
              </DialogDescription>
            </div>
          </div>

          <FilePreview
            key={file.id}
            file={file}
            src={contentUrl(file)}
            downloadHref={contentUrl(file, true)}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="icon-lg"
              disabled={!hasPrev}
              onClick={() => onIndexChange(index! - 1)}
              aria-label="Previous file"
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon-lg"
              disabled={!hasNext}
              onClick={() => onIndexChange(index! + 1)}
              aria-label="Next file"
            >
              <ChevronRight />
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums">
              {index! + 1} of {files.length}
            </span>
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="lg" onClick={() => onShowDetails(file)}>
                <Info aria-hidden />
                Details
              </Button>
              <Button size="lg" asChild>
                <a href={contentUrl(file, true)} download>
                  <Download aria-hidden />
                  Download
                </a>
              </Button>
            </div>
          </div>
        </DialogContent>
      )}
    </Dialog>
  )
}
