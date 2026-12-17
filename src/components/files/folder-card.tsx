"use client"

import { motion } from "framer-motion"
import {
  FolderClosed,
  FolderInput,
  FolderOpen,
  MoreHorizontal,
  PencilLine,
  Trash2,
} from "lucide-react"
import Link from "next/link"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { formatDateTime, formatRelative } from "@/lib/format"
import { folderHref } from "@/lib/routes"
import { cn } from "@/lib/utils"
import type { FolderItem } from "@/types/domain"

import { DRAG_FILE, DRAG_FOLDER, MenuItems, type MenuEntry } from "./item-menu"

export type FolderAction = "open" | "rename" | "move" | "trash"

const MENU: MenuEntry<FolderAction>[] = [
  { action: "open", label: "Open", icon: FolderOpen },
  { action: "rename", label: "Rename", icon: PencilLine, shortcut: "F2" },
  { action: "move", label: "Move to…", icon: FolderInput },
  {
    action: "trash",
    label: "Move to trash",
    icon: Trash2,
    shortcut: "Del",
    destructive: true,
    separated: true,
  },
]

export type DropPayload = { kind: "file" | "folder"; id: string }

/** Reads a Stratus drag payload, if the drag carries one. */
export function readDrop(event: React.DragEvent): DropPayload | null {
  const file = event.dataTransfer.getData(DRAG_FILE)
  if (file) return { kind: "file", id: file }
  const folder = event.dataTransfer.getData(DRAG_FOLDER)
  if (folder) return { kind: "folder", id: folder }
  return null
}

const carriesItem = (event: React.DragEvent) =>
  event.dataTransfer.types.includes(DRAG_FILE) || event.dataTransfer.types.includes(DRAG_FOLDER)

export function FolderCard({
  folder,
  index,
  location,
  onAction,
  onDropItem,
}: {
  folder: FolderItem
  index: number
  location?: string
  onAction: (folder: FolderItem, action: FolderAction) => void
  onDropItem?: (payload: DropPayload, target: FolderItem) => void
}) {
  const [over, setOver] = useState(false)
  const act = (action: FolderAction) => onAction(folder, action)

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{
        duration: 0.25,
        delay: Math.min(index, 12) * 0.03,
        ease: [0.22, 1, 0.36, 1],
        layout: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
      }}
      className="list-none"
    >
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              "group relative hover-lift rounded-2xl glass transition-shadow",
              over && "ring-2 ring-[var(--ft-folder)]",
            )}
            onDragOver={(event) => {
              if (!onDropItem || !carriesItem(event)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = "move"
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              setOver(false)
              const payload = readDrop(event)
              if (!payload || !onDropItem || payload.id === folder.id) return
              event.preventDefault()
              onDropItem(payload, folder)
            }}
          >
            <Link
              href={folderHref(folder.id)}
              data-drive-item
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(DRAG_FOLDER, folder.id)
                event.dataTransfer.effectAllowed = "move"
              }}
              onKeyDown={(event) => {
                if (event.key === "F2") {
                  event.preventDefault()
                  act("rename")
                } else if (event.key === "Delete") {
                  event.preventDefault()
                  act("trash")
                }
              }}
              className="flex items-center gap-3 rounded-2xl p-4 pr-12 outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
              aria-label={`Folder ${folder.name}`}
            >
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--ft-folder)]"
                style={{ background: "color-mix(in oklab, var(--ft-folder) 16%, transparent)" }}
              >
                {over ? <FolderOpen className="size-5" /> : <FolderClosed className="size-5" />}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium" title={folder.name}>
                  {folder.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {location ?? (
                    <time
                      dateTime={folder.createdAt}
                      title={formatDateTime(folder.createdAt)}
                      suppressHydrationWarning
                    >
                      Created {formatRelative(folder.createdAt)}
                    </time>
                  )}
                </span>
              </span>
            </Link>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground data-[state=open]:opacity-100 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100"
                  aria-label={`Actions for folder ${folder.name}`}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <MenuItems kind="dropdown" entries={MENU} onAction={act} />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-48">
          <MenuItems kind="context" entries={MENU} onAction={act} />
        </ContextMenuContent>
      </ContextMenu>
    </motion.li>
  )
}
