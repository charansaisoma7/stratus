"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { MAX_NAME_LENGTH, splitFilename } from "@/lib/file-policy"
import { CATEGORY_META, formatBytes } from "@/lib/file-types"
import { formatDateTime } from "@/lib/format"
import type { FileItem } from "@/types/domain"

import { FileTypeIcon } from "./file-type-icon"

const renameForm = z.object({
  base: z
    .string()
    .trim()
    .min(1, "Enter a name for the file.")
    .max(MAX_NAME_LENGTH - 17, "That name is too long.")
    .refine((value) => !/[\\/<>:"|?*]/.test(value), "Names can't contain \\ / < > : \" | ? or *."),
})

export function RenameDialog({
  file,
  onOpenChange,
  onRename,
}: {
  file: FileItem | null
  onOpenChange: (open: boolean) => void
  onRename: (file: FileItem, base: string) => void
}) {
  const { base, ext } = splitFilename(file?.name ?? "")
  const form = useForm<z.infer<typeof renameForm>>({
    resolver: zodResolver(renameForm),
    values: { base },
  })

  // Select the name without its extension, like a desktop file manager.
  useEffect(() => {
    if (!file) return
    const id = requestAnimationFrame(() => {
      const input = document.getElementById("rename-input") as HTMLInputElement | null
      input?.select()
    })
    return () => cancelAnimationFrame(id)
  }, [file])

  const error = form.formState.errors.base?.message

  return (
    <Dialog open={!!file} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          noValidate
          onSubmit={form.handleSubmit(({ base: next }) => {
            if (file) onRename(file, next)
          })}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>Rename file</DialogTitle>
            <DialogDescription>The file type stays the same.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="rename-input">Name</Label>
            <InputGroup>
              <InputGroupInput
                id="rename-input"
                autoComplete="off"
                aria-invalid={!!error}
                aria-describedby={error ? "rename-error" : undefined}
                {...form.register("base")}
              />
              {ext && (
                <InputGroupAddon align="inline-end">
                  <InputGroupText>.{ext}</InputGroupText>
                </InputGroupAddon>
              )}
            </InputGroup>
            {error && (
              <p id="rename-error" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="lg">
              Rename
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DetailsSheet({
  file,
  location,
  onOpenChange,
}: {
  file: FileItem | null
  location?: string
  onOpenChange: (open: boolean) => void
}) {
  const rows: [string, React.ReactNode][] = file
    ? [
        ["Type", `${CATEGORY_META[file.category].label}, .${file.extension}`],
        [
          "Size",
          <span key="size" className="tabular-nums">
            {formatBytes(file.size)}{" "}
            <span className="text-muted-foreground">({file.size.toLocaleString("en")} bytes)</span>
          </span>,
        ],
        ...(location ? [["Location", location] as [string, React.ReactNode]] : []),
        ["Owner", file.ownerName],
        ["Uploaded", formatDateTime(file.createdAt)],
        ["Modified", formatDateTime(file.updatedAt)],
      ]
    : []

  return (
    <Sheet open={!!file} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-sm">
        {file && (
          <>
            <SheetHeader className="gap-4 border-b border-border/60 p-6">
              <FileTypeIcon
                name={file.name}
                className="size-14 rounded-2xl"
                iconClassName="size-7"
              />
              <div>
                <SheetTitle className="[overflow-wrap:anywhere]">{file.name}</SheetTitle>
                <SheetDescription>File details</SheetDescription>
              </div>
            </SheetHeader>
            <dl className="grid gap-4 p-6 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[6rem_1fr] gap-3">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
