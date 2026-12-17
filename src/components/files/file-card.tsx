"use client"

import { motion } from "framer-motion"
import {
  Download,
  Eye,
  FolderInput,
  Info,
  LogOut,
  MoreHorizontal,
  PencilLine,
  Share2,
  Trash2,
  Users,
} from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { CATEGORY_META, formatBytes } from "@/lib/file-types"
import { formatDateTime, formatRelative } from "@/lib/format"
import { contentUrl } from "@/lib/routes"
import { cn } from "@/lib/utils"
import type { FileItem } from "@/types/domain"

import { FileTypeIcon } from "./file-type-icon"
import { DRAG_FILE, MenuItems, type MenuEntry } from "./item-menu"

export type FileAction =
  "preview" | "download" | "share" | "rename" | "move" | "details" | "trash" | "leave"

/** What someone a file was shared with can do. */
export const RECIPIENT_ACTIONS: FileAction[] = ["preview", "download", "details", "leave"]

const MENU: MenuEntry<FileAction>[] = [
  { action: "preview", label: "Open", icon: Eye },
  { action: "download", label: "Download", icon: Download },
  { action: "share", label: "Share", icon: Share2 },
  { action: "rename", label: "Rename", icon: PencilLine, shortcut: "F2" },
  { action: "move", label: "Move to…", icon: FolderInput },
  { action: "details", label: "Details", icon: Info },
  {
    action: "trash",
    label: "Move to trash",
    icon: Trash2,
    shortcut: "Del",
    destructive: true,
    separated: true,
  },
  {
    action: "leave",
    label: "Remove from Shared",
    icon: LogOut,
    destructive: true,
    separated: true,
  },
]

const OWNER_ACTIONS = MENU.map((m) => m.action).filter((a) => a !== "leave")

/** Thumbnail: the image itself for images, a tinted type tile for everything else. */
function Thumbnail({ file }: { file: FileItem }) {
  const [failed, setFailed] = useState(false)
  const color = CATEGORY_META[file.category].colorVar

  if (file.category === "image" && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- authenticated route; next/image can't forward the session cookie
      <img
        src={contentUrl(file)}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
    )
  }
  return (
    <div
      className="relative flex size-full items-center justify-center overflow-hidden"
      style={{ background: `color-mix(in oklab, ${color} 8%, transparent)` }}
    >
      {/* Strata bands in the category color, echoing the brand mark. */}
      <span
        aria-hidden
        className="absolute inset-x-6 top-[58%] h-2 rounded-full opacity-25 blur-[2px]"
        style={{ background: color }}
      />
      <span
        aria-hidden
        className="absolute inset-x-10 top-[70%] h-2 rounded-full opacity-15 blur-[2px]"
        style={{ background: color }}
      />
      <FileTypeIcon
        name={file.name}
        className="relative size-14 rounded-2xl"
        iconClassName="size-7"
      />
      <span className="absolute right-3 bottom-2 text-[11px] font-semibold tracking-wide text-muted-foreground">
        {file.extension.toUpperCase()}
      </span>
    </div>
  )
}

export function FileCard({
  file,
  index,
  pending,
  location,
  actions,
  onAction,
}: {
  file: FileItem
  index: number
  pending?: boolean
  /** Shown under the name in search results. */
  location?: string
  /** Owner actions unless given. */
  actions?: FileAction[]
  onAction: (file: FileItem, action: FileAction) => void
}) {
  const allowed = actions ?? OWNER_ACTIONS
  const menu = MENU.filter((m) => allowed.includes(m.action))
  const can = (action: FileAction) => allowed.includes(action)
  const act = (action: FileAction) => can(action) && onAction(file, action)

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: pending ? 0.5 : 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{
        duration: 0.3,
        delay: Math.min(index, 12) * 0.035,
        ease: [0.22, 1, 0.36, 1],
        // The stagger is for arrival only: reflow after a delete moves together.
        layout: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
      }}
      className="list-none"
    >
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div className="group relative h-full hover-lift rounded-2xl glass">
            <button
              type="button"
              data-drive-item
              draggable={can("move")}
              onDragStart={(event) => {
                event.dataTransfer.setData(DRAG_FILE, file.id)
                event.dataTransfer.effectAllowed = "move"
              }}
              onClick={() => act("preview")}
              onKeyDown={(event) => {
                if (event.key === "F2") {
                  event.preventDefault()
                  act("rename")
                } else if (event.key === "Delete") {
                  event.preventDefault()
                  act("trash")
                }
              }}
              className="flex w-full flex-col overflow-hidden rounded-2xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60"
              aria-label={`${file.name}, ${formatBytes(file.size)}${file.shared ? ", shared" : ""}`}
            >
              <div className="aspect-[4/3] w-full overflow-hidden rounded-t-2xl">
                <Thumbnail file={file} />
              </div>
              <div className="flex flex-col gap-1 p-4 pr-12">
                <p className="flex items-center gap-1.5 text-sm font-medium" title={file.name}>
                  <span className="truncate">{file.name}</span>
                  {file.shared && (
                    <Users
                      aria-hidden
                      className="size-3.5 shrink-0 text-muted-foreground"
                      data-testid="shared-marker"
                    />
                  )}
                </p>
                {location && (
                  <p className="truncate text-xs text-muted-foreground" title={location}>
                    {location}
                  </p>
                )}
                <p className="flex justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>{formatBytes(file.size)}</span>
                  <time
                    dateTime={file.createdAt}
                    title={formatDateTime(file.createdAt)}
                    suppressHydrationWarning
                  >
                    {formatRelative(file.createdAt)}
                  </time>
                </p>
              </div>
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "absolute right-2 bottom-3 text-muted-foreground opacity-100 hover:text-foreground data-[state=open]:opacity-100 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100",
                  )}
                  aria-label={`Actions for ${file.name}`}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <MenuItems kind="dropdown" entries={menu} onAction={act} />
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-48">
          <MenuItems kind="context" entries={menu} onAction={act} />
        </ContextMenuContent>
      </ContextMenu>
    </motion.li>
  )
}
