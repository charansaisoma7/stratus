"use client"

import { AnimatePresence, motion } from "framer-motion"
import { Check, ChevronDown, RotateCcw, X } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { formatBytes } from "@/lib/file-types"
import { cn } from "@/lib/utils"

import { FileTypeIcon } from "./file-type-icon"
import { useUploads, type UploadItem } from "./upload-provider"

function statusText(item: UploadItem) {
  switch (item.status) {
    case "queued":
      return "Waiting"
    case "uploading":
      return `${item.progress}% of ${formatBytes(item.size)}`
    case "done":
      return formatBytes(item.size)
    case "canceled":
      return "Canceled"
    case "error":
      return item.error ?? "Upload failed"
  }
}

function UploadRow({ item }: { item: UploadItem }) {
  const { cancel, retry } = useUploads()
  const active = item.status === "uploading" || item.status === "queued"

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0 }}
      className="flex items-center gap-3 px-4 py-3"
    >
      <FileTypeIcon name={item.name} className="size-9 rounded-lg" iconClassName="size-4" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={item.name}>
          {item.name}
        </p>
        <p
          className={cn(
            "truncate text-xs tabular-nums",
            item.status === "error" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {statusText(item)}
        </p>
        {active && (
          <div
            role="progressbar"
            aria-label={`Uploading ${item.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={item.progress}
            className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
          >
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-primary to-[var(--ft-document)]"
              initial={false}
              animate={{ width: `${item.status === "queued" ? 0 : Math.max(item.progress, 3)}%` }}
              transition={{ type: "spring", stiffness: 200, damping: 30 }}
            />
          </div>
        )}
      </div>
      <AnimatePresence mode="popLayout" initial={false}>
        {item.status === "done" ? (
          <motion.span
            key="done"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 22 }}
            className="flex size-8 items-center justify-center rounded-full bg-[var(--ft-other)]/15 text-[var(--ft-other)]"
          >
            <Check className="size-4" aria-label="Uploaded" />
          </motion.span>
        ) : item.status === "error" && item.retryable ? (
          <Button
            key="retry"
            variant="ghost"
            size="icon"
            onClick={() => retry(item.id)}
            aria-label={`Retry ${item.name}`}
          >
            <RotateCcw className="size-4" />
          </Button>
        ) : active ? (
          <Button
            key="cancel"
            variant="ghost"
            size="icon"
            onClick={() => cancel(item.id)}
            aria-label={`Cancel ${item.name}`}
          >
            <X className="size-4" />
          </Button>
        ) : null}
      </AnimatePresence>
    </motion.li>
  )
}

/** Floating upload queue. Morphs each row's progress bar into a check. */
export function UploadPanel() {
  const { items, clearFinished } = useUploads()
  const [collapsed, setCollapsed] = useState(false)

  const active = items.filter((i) => i.status === "uploading" || i.status === "queued").length
  const done = items.filter((i) => i.status === "done").length
  const failed = items.filter((i) => i.status === "error").length
  const title =
    active > 0
      ? `Uploading ${active} ${active === 1 ? "file" : "files"}`
      : failed > 0
        ? `${done} uploaded, ${failed} failed`
        : `${done} ${done === 1 ? "upload" : "uploads"} complete`

  return (
    <AnimatePresence>
      {items.length > 0 && (
        <motion.section
          aria-label="Uploads"
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className="fixed right-4 bottom-24 z-40 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl glass-strong shadow-2xl lg:bottom-6"
        >
          <header className="flex items-center gap-2 border-b border-border/60 py-2 pr-2 pl-4">
            <h2 className="flex-1 text-sm font-semibold" aria-live="polite">
              {title}
            </h2>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCollapsed((c) => !c)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Show uploads" : "Hide uploads"}
            >
              <ChevronDown
                className={cn("size-4 transition-transform", collapsed && "rotate-180")}
              />
            </Button>
            {active === 0 && (
              <Button
                variant="ghost"
                size="icon"
                onClick={clearFinished}
                aria-label="Close uploads"
              >
                <X className="size-4" />
              </Button>
            )}
          </header>
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.ul
                initial={{ height: 0 }}
                animate={{ height: "auto" }}
                exit={{ height: 0 }}
                className="max-h-72 overflow-y-auto"
              >
                <AnimatePresence initial={false}>
                  {items.map((item) => (
                    <UploadRow key={item.id} item={item} />
                  ))}
                </AnimatePresence>
              </motion.ul>
            )}
          </AnimatePresence>
        </motion.section>
      )}
    </AnimatePresence>
  )
}
