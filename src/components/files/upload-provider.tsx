"use client"

import { usePathname, useRouter } from "next/navigation"
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"

import { ACCEPT_ATTRIBUTE, checkUpload } from "@/lib/file-policy"
import { UploadError, uploadFile } from "@/lib/upload-client"

import { DropOverlay } from "./drop-overlay"
import { UploadPanel } from "./upload-panel"

export type UploadStatus = "queued" | "uploading" | "done" | "error" | "canceled"

export type UploadItem = {
  id: string
  name: string
  size: number
  progress: number
  status: UploadStatus
  error?: string
  /** Destination, fixed when the file was added so navigating away doesn't change it. */
  folderId: string | null
  /** False when the file was rejected before upload (type, size). */
  retryable?: boolean
}

type UploadContextValue = {
  items: UploadItem[]
  /** Queue files for upload into the current folder. */
  enqueue: (files: FileList | File[]) => void
  openPicker: () => void
  cancel: (id: string) => void
  retry: (id: string) => void
  clearFinished: () => void
}

const UploadContext = createContext<UploadContextValue | null>(null)

export function useUploads() {
  const value = use(UploadContext)
  if (!value) throw new Error("useUploads must be used inside <UploadProvider>")
  return value
}

const CONCURRENCY = 3

export function UploadProvider({
  ownerId,
  maxUploadBytes,
  children,
}: {
  ownerId: string
  maxUploadBytes: number
  children: React.ReactNode
}) {
  const router = useRouter()
  // Uploads land in the folder being viewed; everywhere else, in My files.
  const folderMatch = /^\/files\/folder\/([^/]+)/.exec(usePathname())
  const folderId = folderMatch ? decodeURIComponent(folderMatch[1]!) : null
  const [items, setItems] = useState<UploadItem[]>([])
  const files = useRef(new Map<string, File>())
  const controllers = useRef(new Map<string, AbortController>())
  const inputRef = useRef<HTMLInputElement>(null)
  const batch = useRef({ done: 0, failed: 0 })

  const patch = useCallback((id: string, update: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...update } : item)))
  }, [])

  const start = useCallback(
    async (item: UploadItem) => {
      const file = files.current.get(item.id)
      if (!file) return
      const controller = new AbortController()
      controllers.current.set(item.id, controller)
      patch(item.id, { status: "uploading", progress: 0, error: undefined })
      let last = 0
      try {
        await uploadFile(file, {
          ownerId,
          folderId: item.folderId,
          signal: controller.signal,
          onProgress: (fraction) => {
            // Throttle renders to whole percents.
            const pct = Math.round(fraction * 100)
            if (pct !== last) {
              last = pct
              patch(item.id, { progress: pct })
            }
          },
        })
        patch(item.id, { status: "done", progress: 100 })
        files.current.delete(item.id)
        batch.current.done += 1
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          patch(item.id, { status: "canceled" })
        } else {
          const message =
            error instanceof UploadError ? error.message : "The upload failed. Try again."
          if (!(error instanceof UploadError)) console.error(error)
          patch(item.id, { status: "error", error: message, retryable: true })
          batch.current.failed += 1
        }
      } finally {
        controllers.current.delete(item.id)
      }
    },
    [ownerId, patch],
  )

  // Pump: keep up to CONCURRENCY uploads running.
  useEffect(() => {
    const active = items.filter((i) => i.status === "uploading").length
    const queued = items.filter((i) => i.status === "queued")
    queued.slice(0, Math.max(0, CONCURRENCY - active)).forEach((item) => void start(item))

    if (active === 0 && queued.length === 0) {
      const { done, failed } = batch.current
      if (done + failed > 0) {
        batch.current = { done: 0, failed: 0 }
        if (failed === 0) toast.success(done === 1 ? "File uploaded" : `${done} files uploaded`)
        else if (done === 0)
          toast.error(failed === 1 ? "Upload failed" : `${failed} uploads failed`)
        else toast.warning(`${done} uploaded, ${failed} failed`)
        router.refresh()
      }
    }
  }, [items, start, router])

  const enqueue = useCallback(
    (list: FileList | File[]) => {
      const next: UploadItem[] = []
      for (const file of Array.from(list)) {
        const id = crypto.randomUUID()
        const check = checkUpload(file, maxUploadBytes)
        if (check.ok) {
          files.current.set(id, file)
          next.push({
            id,
            name: check.name,
            size: file.size,
            progress: 0,
            status: "queued",
            folderId,
          })
        } else {
          next.push({
            id,
            folderId,
            name: file.name,
            size: file.size,
            progress: 0,
            status: "error",
            error: check.reason,
          })
        }
      }
      if (next.length) setItems((current) => [...current, ...next])
    },
    [maxUploadBytes, folderId],
  )

  const cancel = useCallback(
    (id: string) => {
      const controller = controllers.current.get(id)
      if (controller) controller.abort()
      else patch(id, { status: "canceled" })
      files.current.delete(id)
    },
    [patch],
  )

  const retry = useCallback(
    (id: string) => {
      if (files.current.has(id)) patch(id, { status: "queued", progress: 0, error: undefined })
    },
    [patch],
  )

  const clearFinished = useCallback(() => {
    setItems((current) => {
      const keep = current.filter((i) => i.status === "queued" || i.status === "uploading")
      for (const item of current) if (!keep.includes(item)) files.current.delete(item.id)
      return keep
    })
  }, [])

  const openPicker = useCallback(() => inputRef.current?.click(), [])

  // Warn before leaving while bytes are still moving.
  const busy = items.some((i) => i.status === "uploading" || i.status === "queued")
  useEffect(() => {
    if (!busy) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [busy])

  const value = useMemo(
    () => ({ items, enqueue, openPicker, cancel, retry, clearFinished }),
    [items, enqueue, openPicker, cancel, retry, clearFinished],
  )

  return (
    <UploadContext value={value}>
      {children}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="upload-input"
        onChange={(event) => {
          if (event.target.files) enqueue(event.target.files)
          event.target.value = ""
        }}
      />
      <DropOverlay onDrop={enqueue} maxUploadBytes={maxUploadBytes} />
      <UploadPanel />
    </UploadContext>
  )
}
