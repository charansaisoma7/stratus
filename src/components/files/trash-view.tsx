"use client"

import { AnimatePresence, motion } from "framer-motion"
import { FolderClosed, RotateCcw, Trash2 } from "lucide-react"
import { useOptimistic, useState, useTransition } from "react"
import { toast } from "sonner"

import { EmptyState } from "@/components/states/empty-state"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { formatBytes } from "@/lib/file-types"
import { formatDateTime, formatRelative } from "@/lib/format"
import type { Result } from "@/lib/result"
import { deleteFileForeverAction, restoreFileAction } from "@/server/actions/files"
import {
  deleteFolderForeverAction,
  emptyTrashAction,
  restoreFolderAction,
} from "@/server/actions/folders"
import type { FileItem, FolderItem } from "@/types/domain"

import { FileTypeIcon } from "./file-type-icon"

type Entry = { kind: "folder"; item: FolderItem } | { kind: "file"; item: FileItem }

const DAY = 86_400_000

function daysLeft(trashedAt: string, retentionDays: number, now = Date.now()) {
  const left = Math.ceil((new Date(trashedAt).getTime() + retentionDays * DAY - now) / DAY)
  return Math.max(0, left)
}

export function TrashView({
  folders,
  files,
  retentionDays,
}: {
  folders: FolderItem[]
  files: FileItem[]
  retentionDays: number
}) {
  const entries: Entry[] = [
    ...folders.map((item) => ({ kind: "folder" as const, item })),
    ...files.map((item) => ({ kind: "file" as const, item })),
  ].sort((a, b) => b.item.trashedAt!.localeCompare(a.item.trashedAt!))

  const [visible, remove] = useOptimistic(entries, (state, id: string | "all") =>
    id === "all" ? [] : state.filter((e) => e.item.id !== id),
  )
  const [, startTransition] = useTransition()
  const [confirming, setConfirming] = useState<Entry | "all" | null>(null)

  function run<T>(
    id: string | "all",
    action: () => Promise<Result<T>>,
    message: (data: T) => string,
  ) {
    startTransition(async () => {
      remove(id)
      const result = await action()
      if (result.ok) toast.success(message(result.data))
      else toast.error(result.error.message)
    })
  }

  const restore = (entry: Entry) =>
    entry.kind === "file"
      ? run(
          entry.item.id,
          () => restoreFileAction({ id: entry.item.id }),
          (data) =>
            data.movedToRoot
              ? `Restored ${entry.item.name} to My files. Its folder is gone.`
              : `Restored ${entry.item.name}`,
        )
      : run(
          entry.item.id,
          () => restoreFolderAction({ id: entry.item.id }),
          (data) =>
            data.renamed
              ? `Restored as ${data.renamed}, since that name was taken`
              : data.movedToRoot
                ? `Restored ${entry.item.name} to My files`
                : `Restored ${entry.item.name}`,
        )

  const deleteForever = (target: Entry | "all") => {
    setConfirming(null)
    if (target === "all") {
      run(
        "all",
        () => emptyTrashAction(),
        () => "Trash emptied",
      )
    } else if (target.kind === "file") {
      run(
        target.item.id,
        () => deleteFileForeverAction({ id: target.item.id }),
        () => `Deleted ${target.item.name} for good`,
      )
    } else {
      run(
        target.item.id,
        () => deleteFolderForeverAction({ id: target.item.id }),
        () => `Deleted ${target.item.name} for good`,
      )
    }
  }

  if (visible.length === 0) {
    return (
      <EmptyState
        icon={Trash2}
        title="Trash is empty"
        description={`Files and folders you delete land here for ${retentionDays} days, so you can restore them.`}
      />
    )
  }

  const confirmTitle =
    confirming === "all"
      ? "Empty the trash?"
      : confirming
        ? `Delete ${confirming.item.name} for good?`
        : ""
  const confirmBody =
    confirming === "all"
      ? `Everything in the trash (${visible.length} ${visible.length === 1 ? "item" : "items"}) is deleted permanently. You can't undo this.`
      : confirming?.kind === "folder"
        ? "The folder and everything inside it are deleted permanently. You can't undo this."
        : "The file is deleted permanently and its space freed. You can't undo this."

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button variant="outline" size="lg" onClick={() => setConfirming("all")}>
          <Trash2 aria-hidden />
          Empty trash
        </Button>
      </div>

      <ul aria-label="Items in trash" className="grid gap-2">
        <AnimatePresence initial={false}>
          {visible.map((entry) => {
            const left = daysLeft(entry.item.trashedAt!, retentionDays)
            return (
              <motion.li
                key={entry.item.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -16 }}
                className="flex flex-wrap items-center gap-3 rounded-2xl glass p-3 sm:flex-nowrap sm:p-4"
              >
                {entry.kind === "folder" ? (
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--ft-folder)]"
                    style={{ background: "color-mix(in oklab, var(--ft-folder) 16%, transparent)" }}
                  >
                    <FolderClosed className="size-5" />
                  </span>
                ) : (
                  <FileTypeIcon name={entry.item.name} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={entry.item.name}>
                    {entry.item.name}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {entry.kind === "file"
                      ? `${formatBytes(entry.item.size)}, deleted `
                      : "Folder, deleted "}
                    <time
                      dateTime={entry.item.trashedAt!}
                      title={formatDateTime(entry.item.trashedAt!)}
                      suppressHydrationWarning
                    >
                      {formatRelative(entry.item.trashedAt!)}
                    </time>
                    <span className={left <= 3 ? "text-destructive" : undefined}>
                      {left === 0
                        ? ". Removed today."
                        : `. Removed for good in ${left} ${left === 1 ? "day" : "days"}.`}
                    </span>
                  </p>
                </div>
                <div className="flex w-full gap-2 sm:w-auto">
                  <Button
                    variant="outline"
                    size="lg"
                    className="flex-1"
                    onClick={() => restore(entry)}
                  >
                    <RotateCcw aria-hidden />
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    size="lg"
                    className="flex-1 text-destructive hover:text-destructive"
                    onClick={() => setConfirming(entry)}
                  >
                    Delete forever
                  </Button>
                </div>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="[overflow-wrap:anywhere]">{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => confirming && deleteForever(confirming)}
            >
              {confirming === "all" ? "Empty trash" : "Delete forever"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
