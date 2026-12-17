"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery } from "@tanstack/react-query"
import { FolderClosed, FolderPlus, HardDrive } from "lucide-react"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { folderHref } from "@/lib/routes"
import { folderNameSchema } from "@/lib/validation/files"
import { cn } from "@/lib/utils"
import { createFolderAction, folderOptionsAction } from "@/server/actions/folders"
import type { FolderOption } from "@/types/domain"

const nameForm = z.object({ name: folderNameSchema })
type NameValues = z.infer<typeof nameForm>

/** Single-field name dialog used for new and renamed folders. */
export function FolderNameDialog({
  open,
  title,
  description,
  submitLabel,
  initialName = "",
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  title: string
  description: string
  submitLabel: string
  initialName?: string
  onOpenChange: (open: boolean) => void
  /** Return a field error to keep the dialog open. */
  onSubmit: (name: string) => Promise<string | null>
}) {
  const [pending, startTransition] = useTransition()
  const form = useForm<NameValues>({
    resolver: zodResolver(nameForm),
    values: { name: initialName },
  })

  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() =>
      (document.getElementById("folder-name") as HTMLInputElement | null)?.select(),
    )
    return () => cancelAnimationFrame(id)
  }, [open])

  const error = form.formState.errors.name?.message

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          noValidate
          className="grid gap-4"
          onSubmit={form.handleSubmit(({ name }) =>
            startTransition(async () => {
              const fieldError = await onSubmit(name)
              if (fieldError) form.setError("name", { message: fieldError })
            }),
          )}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="folder-name">Name</Label>
            <Input
              id="folder-name"
              autoComplete="off"
              aria-invalid={!!error}
              aria-describedby={error ? "folder-name-error" : undefined}
              {...form.register("name")}
            />
            {error && (
              <p id="folder-name-error" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="lg" disabled={pending}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function NewFolderButton({ parentId }: { parentId: string | null }) {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  return (
    <>
      <Button variant="outline" size="lg" onClick={() => setOpen(true)}>
        <FolderPlus aria-hidden />
        New folder
      </Button>
      <FolderNameDialog
        open={open}
        onOpenChange={setOpen}
        title="New folder"
        description="Folders keep related files together."
        submitLabel="Create folder"
        onSubmit={async (name) => {
          const result = await createFolderAction({ name, parentId })
          if (!result.ok) return result.error.fieldErrors?.name?.[0] ?? result.error.message
          setOpen(false)
          toast.success(`Created ${result.data.name}`, {
            action: { label: "Open", onClick: () => router.push(folderHref(result.data.id)) },
          })
          return null
        }}
      />
    </>
  )
}

/**
 * Pick a destination folder. When moving a folder, it and everything under
 * it are disabled so a folder can't land inside itself.
 */
export function MoveDialog({
  open,
  itemName,
  currentFolderId,
  movingFolderId,
  onOpenChange,
  onMove,
}: {
  open: boolean
  itemName: string
  currentFolderId: string | null
  movingFolderId?: string
  onOpenChange: (open: boolean) => void
  onMove: (folderId: string | null, folderName: string) => void
}) {
  const [selected, setSelected] = useState<string | null | undefined>(undefined)
  const { data, isPending, isError } = useQuery({
    queryKey: ["folder-options"],
    queryFn: async () => {
      const result = await folderOptionsAction()
      if (!result.ok) throw new Error(result.error.message)
      return result.data
    },
    enabled: open,
    staleTime: 0,
  })

  useEffect(() => {
    if (open) setSelected(undefined)
  }, [open])

  const blocked = new Set<string>()
  if (movingFolderId && data) {
    const start = data.findIndex((o) => o.id === movingFolderId)
    if (start !== -1) {
      blocked.add(movingFolderId)
      for (let i = start + 1; i < data.length && data[i]!.depth > data[start]!.depth; i++) {
        blocked.add(data[i]!.id)
      }
    }
  }

  const options: (FolderOption | { id: null; name: string; depth: number; path: string })[] = [
    { id: null, name: "My files", depth: -1, path: "My files" },
    ...(data ?? []),
  ]
  const canMove = selected !== undefined && selected !== currentFolderId

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">Move {itemName}</DialogTitle>
          <DialogDescription>Choose where it should go.</DialogDescription>
        </DialogHeader>
        <div
          role="radiogroup"
          aria-label="Destination folder"
          className="max-h-80 overflow-y-auto rounded-xl border border-border/60 p-1"
        >
          {isPending && open ? (
            <div className="grid gap-2 p-2">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : isError ? (
            <p className="p-3 text-sm text-destructive">
              Folders couldn&apos;t be loaded. Try again.
            </p>
          ) : (
            options.map((option) => {
              const disabled = option.id !== null && blocked.has(option.id)
              const here = option.id === currentFolderId
              const checked = selected === option.id
              return (
                <button
                  key={option.id ?? "root"}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={disabled}
                  onClick={() => setSelected(option.id)}
                  onDoubleClick={() => !disabled && !here && onMove(option.id, option.name)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg py-2 pr-3 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
                    checked && "bg-primary/12 text-foreground hover:bg-primary/15",
                  )}
                  style={{ paddingLeft: `${0.75 + (option.depth + 1) * 1}rem` }}
                >
                  {option.id === null ? (
                    <HardDrive className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  ) : (
                    <FolderClosed className="size-4 shrink-0 text-[var(--ft-folder)]" aria-hidden />
                  )}
                  <span className="truncate">{option.name}</span>
                  {here && <span className="ml-auto text-xs text-muted-foreground">Current</span>}
                </button>
              )
            })
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="lg"
            disabled={!canMove}
            onClick={() =>
              onMove(
                selected ?? null,
                options.find((o) => o.id === (selected ?? null))?.name ?? "My files",
              )
            }
          >
            Move here
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
