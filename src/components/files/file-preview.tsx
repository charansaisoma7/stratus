"use client"

import { Download } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatBytes, getPreviewKind } from "@/lib/file-types"
import type { FileItem } from "@/types/domain"

import { FileTypeIcon } from "./file-type-icon"

/** Text previews read only the first 256 KB, using a Range request. */
const TEXT_PREVIEW_BYTES = 256 * 1024

type Previewable = Pick<FileItem, "name" | "size" | "extension">

/** Where to read the bytes from: the signed-in route, or a public link. */
export type PreviewSource = { src: string; downloadHref: string }

function TextPreview({ file, src, downloadHref }: { file: Previewable } & PreviewSource) {
  const [state, setState] = useState<{ text?: string; error?: boolean }>({})

  useEffect(() => {
    const controller = new AbortController()
    fetch(src, {
      headers: { Range: `bytes=0-${TEXT_PREVIEW_BYTES - 1}` },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        return response.text()
      })
      .then((text) => setState({ text }))
      .catch((error) => {
        if (error?.name !== "AbortError") setState({ error: true })
      })
    return () => controller.abort()
  }, [src])

  if (state.error) {
    return (
      <Unavailable
        file={file}
        downloadHref={downloadHref}
        message="This file couldn't be loaded."
      />
    )
  }
  if (state.text === undefined) return <Skeleton className="h-[60vh] w-full rounded-xl" />
  return (
    <div className="max-h-[70vh] overflow-auto rounded-xl bg-muted/50 p-4">
      <pre className="font-mono text-sm leading-relaxed break-words whitespace-pre-wrap">
        {state.text}
      </pre>
      {file.size > TEXT_PREVIEW_BYTES && (
        <p className="mt-4 text-xs text-muted-foreground">
          Showing the first {formatBytes(TEXT_PREVIEW_BYTES, 0)}. Download the file to see all of
          it.
        </p>
      )}
    </div>
  )
}

function Unavailable({
  file,
  message,
  downloadHref,
}: {
  file: Previewable
  message: string
  downloadHref: string
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-xl bg-muted/40 px-6 py-16 text-center">
      <FileTypeIcon name={file.name} className="size-16 rounded-2xl" iconClassName="size-8" />
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
      <Button asChild>
        <a href={downloadHref} download>
          <Download aria-hidden />
          Download
        </a>
      </Button>
    </div>
  )
}

/** The preview itself: image, PDF, player, text, or a download prompt. */
export function FilePreview({ file, src, downloadHref }: { file: Previewable } & PreviewSource) {
  switch (getPreviewKind(file.name)) {
    case "image":
      return (
        <div className="flex max-h-[70vh] items-center justify-center overflow-hidden rounded-xl bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated or signed route */}
          <img src={src} alt={file.name} className="max-h-[70vh] w-auto object-contain" />
        </div>
      )
    case "pdf":
      return (
        <iframe
          src={src}
          title={file.name}
          className="h-[70vh] w-full rounded-xl border-0 bg-white"
        />
      )
    case "video":
      return (
        <video
          src={src}
          controls
          playsInline
          preload="metadata"
          className="max-h-[70vh] w-full rounded-xl bg-black"
        />
      )
    case "audio":
      return (
        <div className="flex flex-col items-center gap-6 rounded-xl bg-muted/40 px-6 py-12">
          <FileTypeIcon name={file.name} className="size-20 rounded-3xl" iconClassName="size-10" />
          <audio src={src} controls preload="metadata" className="w-full max-w-md" />
        </div>
      )
    case "text":
      return <TextPreview file={file} src={src} downloadHref={downloadHref} />
    case "none":
      return (
        <Unavailable
          file={file}
          downloadHref={downloadHref}
          message={`There's no preview for .${file.extension} files. Download it to open it on your device.`}
        />
      )
  }
}
