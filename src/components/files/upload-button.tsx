"use client"

import { Upload } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { useUploads } from "./upload-provider"

/** Opens the file picker. `compact` shows only the icon below the sm breakpoint. */
export function UploadButton({
  compact = false,
  className,
  variant = "default",
}: {
  compact?: boolean
  className?: string
  variant?: "default" | "outline"
}) {
  const { openPicker } = useUploads()
  return (
    <Button
      variant={variant}
      size="lg"
      onClick={openPicker}
      className={cn(compact && "max-sm:size-9 max-sm:px-0", className)}
      aria-label={compact ? "Upload files" : undefined}
    >
      <Upload aria-hidden />
      <span className={cn(compact && "max-sm:sr-only")}>Upload</span>
    </Button>
  )
}
