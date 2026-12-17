"use client"

import { UploadCloud } from "lucide-react"
import { AnimatePresence, motion } from "framer-motion"
import { useEffect, useRef, useState } from "react"

import { formatBytes } from "@/lib/file-types"

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false

/** Full-window drop target that appears while files are dragged over the app. */
export function DropOverlay({
  onDrop,
  maxUploadBytes,
}: {
  onDrop: (files: FileList) => void
  maxUploadBytes: number
}) {
  const [active, setActive] = useState(false)
  const depth = useRef(0)

  useEffect(() => {
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth.current += 1
      setActive(true)
    }
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy"
    }
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setActive(false)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth.current = 0
      setActive(false)
      if (event.dataTransfer?.files.length) onDrop(event.dataTransfer.files)
    }
    window.addEventListener("dragenter", enter)
    window.addEventListener("dragover", over)
    window.addEventListener("dragleave", leave)
    window.addEventListener("drop", drop)
    return () => {
      window.removeEventListener("dragenter", enter)
      window.removeEventListener("dragover", over)
      window.removeEventListener("dragleave", leave)
      window.removeEventListener("drop", drop)
    }
  }, [onDrop])

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="drop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/60 p-6 backdrop-blur-sm"
          role="presentation"
        >
          <motion.div
            initial={{ scale: 0.96, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            className="flex w-full max-w-lg flex-col items-center rounded-3xl border-2 border-dashed border-primary/60 glass-strong px-8 py-14 text-center"
          >
            <motion.span
              animate={{ y: [0, -6, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-primary/15 text-primary"
            >
              <UploadCloud className="size-8" aria-hidden />
            </motion.span>
            <p className="font-display text-2xl font-semibold">Drop to upload</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Add as many files as you like, up to {formatBytes(maxUploadBytes, 0)} each.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
