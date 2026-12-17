"use client"

import { AnimatePresence } from "framer-motion"
import { useRouter } from "next/navigation"
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react"
import { toast } from "sonner"

import { buildRenamedFilename, sanitizeFolderName } from "@/lib/file-policy"
import type { Result } from "@/lib/result"
import { contentUrl, folderHref } from "@/lib/routes"
import {
  moveFilesAction,
  renameFileAction,
  restoreFileAction,
  trashFileAction,
} from "@/server/actions/files"
import {
  moveFolderAction,
  renameFolderAction,
  restoreFolderAction,
  trashFolderAction,
} from "@/server/actions/folders"
import { removePersonAction } from "@/server/actions/shares"
import type { FileItem, FolderItem } from "@/types/domain"

import { FileCard, type FileAction } from "./file-card"
import { DetailsSheet, RenameDialog } from "./file-dialogs"
import { FilePreviewDialog } from "./file-preview-dialog"
import { FolderCard, type DropPayload, type FolderAction } from "./folder-card"
import { FolderNameDialog, MoveDialog } from "./folder-dialogs"
import { ShareDialog } from "./share-dialog"

type Located<T> = T & {
  /** Folder path, shown on the card and in Details. */
  location?: string
  /** Card-only line that replaces the location, e.g. "Shared by Jonas Reyes". */
  subtitle?: string
  shareId?: string
}

type Change =
  | { type: "remove-file"; id: string }
  | { type: "rename-file"; id: string; name: string }
  | { type: "remove-folder"; id: string }
  | { type: "rename-folder"; id: string; name: string }

type State = { files: Located<FileItem>[]; folders: Located<FolderItem>[] }

function apply(state: State, change: Change): State {
  switch (change.type) {
    case "remove-file":
      return { ...state, files: state.files.filter((f) => f.id !== change.id) }
    case "rename-file":
      return {
        ...state,
        files: state.files.map((f) => (f.id === change.id ? { ...f, name: change.name } : f)),
      }
    case "remove-folder":
      return { ...state, folders: state.folders.filter((f) => f.id !== change.id) }
    case "rename-folder":
      return {
        ...state,
        folders: state.folders.map((f) => (f.id === change.id ? { ...f, name: change.name } : f)),
      }
  }
}

function download(file: FileItem) {
  const link = document.createElement("a")
  link.href = contentUrl(file, true)
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
}

/** Arrow-key movement between cards in one grid, following its visual columns. */
function moveFocus(event: React.KeyboardEvent<HTMLUListElement>) {
  const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]
  if (!keys.includes(event.key)) return
  const cards = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-drive-item]"))
  const current = cards.indexOf(document.activeElement as HTMLElement)
  if (current === -1) return
  const top = cards[0]!.getBoundingClientRect().top
  const columns = Math.max(1, cards.filter((c) => c.getBoundingClientRect().top === top).length)
  const next = {
    ArrowLeft: current - 1,
    ArrowRight: current + 1,
    ArrowUp: current - columns,
    ArrowDown: current + columns,
    Home: 0,
    End: cards.length - 1,
  }[event.key]!
  if (next >= 0 && next < cards.length) {
    event.preventDefault()
    cards[next]!.focus()
  }
}

type Moving = { kind: "file"; item: FileItem } | { kind: "folder"; item: FolderItem }

/**
 * Folders and files for one view: My files, a folder, a type, search results
 * or recent uploads. `folderId` is set only on folder views, where moving an
 * item out should remove it from the grid right away.
 */
export function FileBrowser({
  files,
  folders = [],
  folderId,
  empty,
  openFileId,
  actions,
}: {
  files: Located<FileItem>[]
  folders?: Located<FolderItem>[]
  folderId?: string | null
  empty: React.ReactNode
  openFileId?: string
  /** Limit what cards offer, e.g. for files shared with the viewer. */
  actions?: FileAction[]
}) {
  const router = useRouter()
  const [state, addChange] = useOptimistic<State, Change>({ files, folders }, apply)
  const [, startTransition] = useTransition()
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [renamingFile, setRenamingFile] = useState<FileItem | null>(null)
  const [renamingFolder, setRenamingFolder] = useState<FolderItem | null>(null)
  const [moving, setMoving] = useState<Moving | null>(null)
  const [details, setDetails] = useState<FileItem | null>(null)
  const [sharing, setSharing] = useState<FileItem | null>(null)
  const opened = useRef(false)

  // Deep link from search: /files?file=<id> opens that file's preview.
  useEffect(() => {
    if (!openFileId || opened.current) return
    const index = files.findIndex((f) => f.id === openFileId)
    if (index !== -1) {
      opened.current = true
      setPreviewIndex(index)
    }
  }, [openFileId, files])

  const isFolderView = folderId !== undefined

  function run<T>(
    change: Change | null,
    action: () => Promise<Result<T>>,
    done: (data: T) => void,
  ) {
    startTransition(async () => {
      if (change) addChange(change)
      const result = await action()
      if (result.ok) done(result.data)
      else toast.error(result.error.message)
    })
  }

  const trashFile = (file: FileItem) =>
    run(
      { type: "remove-file", id: file.id },
      () => trashFileAction({ id: file.id }),
      () =>
        toast.success(`Moved ${file.name} to trash`, {
          action: {
            label: "Undo",
            onClick: () =>
              void restoreFileAction({ id: file.id }).then((r) =>
                r.ok ? router.refresh() : toast.error(r.error.message),
              ),
          },
        }),
    )

  const trashFolder = (folder: FolderItem) =>
    run(
      { type: "remove-folder", id: folder.id },
      () => trashFolderAction({ id: folder.id }),
      () =>
        toast.success(`Moved ${folder.name} to trash`, {
          action: {
            label: "Undo",
            onClick: () =>
              void restoreFolderAction({ id: folder.id }).then((r) =>
                r.ok ? router.refresh() : toast.error(r.error.message),
              ),
          },
        }),
    )

  const moveFile = (file: FileItem, target: string | null, targetName: string) =>
    run(
      isFolderView && target !== folderId ? { type: "remove-file", id: file.id } : null,
      () => moveFilesAction({ ids: [file.id], folderId: target }),
      () => toast.success(`Moved ${file.name} to ${targetName}`),
    )

  const moveFolder = (folder: FolderItem, target: string | null, targetName: string) =>
    run(
      target !== folder.parentId ? { type: "remove-folder", id: folder.id } : null,
      () => moveFolderAction({ id: folder.id, parentId: target }),
      () => toast.success(`Moved ${folder.name} to ${targetName}`),
    )

  const onFileAction = (file: FileItem, action: FileAction) => {
    switch (action) {
      case "preview":
        setPreviewIndex(state.files.findIndex((f) => f.id === file.id))
        break
      case "download":
        download(file)
        break
      case "rename":
        setRenamingFile(file)
        break
      case "move":
        setMoving({ kind: "file", item: file })
        break
      case "details":
        setDetails(file)
        break
      case "share":
        setSharing(file)
        break
      case "trash":
        trashFile(file)
        break
      case "leave": {
        const shareId = state.files.find((f) => f.id === file.id)?.shareId
        if (!shareId) break
        run(
          { type: "remove-file", id: file.id },
          () => removePersonAction({ id: shareId }),
          () => toast.success(`Removed ${file.name} from Shared`),
        )
        break
      }
    }
  }

  const onFolderAction = (folder: FolderItem, action: FolderAction) => {
    switch (action) {
      case "open":
        router.push(folderHref(folder.id))
        break
      case "rename":
        setRenamingFolder(folder)
        break
      case "move":
        setMoving({ kind: "folder", item: folder })
        break
      case "trash":
        trashFolder(folder)
        break
    }
  }

  const onDropItem = (payload: DropPayload, target: FolderItem) => {
    if (payload.kind === "file") {
      const file = state.files.find((f) => f.id === payload.id)
      if (file) moveFile(file, target.id, target.name)
    } else {
      const folder = state.folders.find((f) => f.id === payload.id)
      if (folder) moveFolder(folder, target.id, target.name)
    }
  }

  const renameFile = (file: FileItem, base: string) => {
    setRenamingFile(null)
    const name = buildRenamedFilename(base, file.name)
    if (!name || name === file.name) return
    run(
      { type: "rename-file", id: file.id, name },
      () => renameFileAction({ id: file.id, name: base }),
      (data) => toast.success(`Renamed to ${data.name}`),
    )
  }

  if (state.files.length === 0 && state.folders.length === 0) return <>{empty}</>

  return (
    <div className="grid gap-8">
      {state.folders.length > 0 && (
        <section aria-labelledby="folders-heading">
          <h2 id="folders-heading" className="mb-3 text-sm font-medium text-muted-foreground">
            Folders
          </h2>
          <ul
            onKeyDown={moveFocus}
            className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
          >
            <AnimatePresence initial mode="popLayout">
              {state.folders.map((folder, index) => (
                <FolderCard
                  key={folder.id}
                  folder={folder}
                  index={index}
                  location={folder.location}
                  onAction={onFolderAction}
                  onDropItem={onDropItem}
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      {state.files.length > 0 && (
        <section aria-labelledby={state.folders.length > 0 ? "files-heading" : undefined}>
          {state.folders.length > 0 && (
            <h2 id="files-heading" className="mb-3 text-sm font-medium text-muted-foreground">
              Files
            </h2>
          )}
          <ul
            onKeyDown={moveFocus}
            className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
          >
            <AnimatePresence initial mode="popLayout">
              {state.files.map((file, index) => (
                <FileCard
                  key={file.id}
                  file={file}
                  index={index}
                  location={file.subtitle ?? file.location}
                  actions={actions}
                  onAction={onFileAction}
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      )}

      <FilePreviewDialog
        files={state.files}
        index={previewIndex}
        onIndexChange={(index) => {
          setPreviewIndex(index)
          // Closing a preview opened from a search link clears ?file= so a reload doesn't reopen it.
          if (index === null && openFileId) {
            const url = new URL(window.location.href)
            url.searchParams.delete("file")
            router.replace(`${url.pathname}${url.search}`, { scroll: false })
          }
        }}
        onShowDetails={(file) => {
          setPreviewIndex(null)
          setDetails(file)
        }}
      />
      <RenameDialog
        file={renamingFile}
        onOpenChange={(open) => !open && setRenamingFile(null)}
        onRename={renameFile}
      />
      <FolderNameDialog
        open={!!renamingFolder}
        onOpenChange={(open) => !open && setRenamingFolder(null)}
        title="Rename folder"
        description="Files inside keep their place."
        submitLabel="Rename"
        initialName={renamingFolder?.name}
        onSubmit={async (name) => {
          const folder = renamingFolder
          if (!folder) return null
          const clean = sanitizeFolderName(name)
          if (clean === folder.name) {
            setRenamingFolder(null)
            return null
          }
          const result = await renameFolderAction({ id: folder.id, name })
          if (!result.ok) return result.error.fieldErrors?.name?.[0] ?? result.error.message
          setRenamingFolder(null)
          toast.success(`Renamed to ${result.data.name}`)
          return null
        }}
      />
      <MoveDialog
        open={!!moving}
        itemName={moving?.item.name ?? ""}
        currentFolderId={
          moving?.kind === "file" ? moving.item.folderId : (moving?.item.parentId ?? null)
        }
        movingFolderId={moving?.kind === "folder" ? moving.item.id : undefined}
        onOpenChange={(open) => !open && setMoving(null)}
        onMove={(target, targetName) => {
          const current = moving
          setMoving(null)
          if (!current) return
          if (current.kind === "file") moveFile(current.item, target, targetName)
          else moveFolder(current.item, target, targetName)
        }}
      />
      <ShareDialog file={sharing} onOpenChange={(open) => !open && setSharing(null)} />
      <DetailsSheet
        file={details}
        location={details ? state.files.find((f) => f.id === details.id)?.location : undefined}
        onOpenChange={(open) => !open && setDetails(null)}
      />
    </div>
  )
}
