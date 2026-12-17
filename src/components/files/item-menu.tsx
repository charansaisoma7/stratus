"use client"

import type { LucideIcon } from "lucide-react"

import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"

export type MenuEntry<A extends string> = {
  action: A
  label: string
  icon: LucideIcon
  shortcut?: string
  destructive?: boolean
  /** Draw a separator above this entry. */
  separated?: boolean
}

/** One menu definition rendered as either a dropdown or a context menu. */
export function MenuItems<A extends string>({
  kind,
  entries,
  onAction,
}: {
  kind: "dropdown" | "context"
  entries: MenuEntry<A>[]
  onAction: (action: A) => void
}) {
  const Item = kind === "dropdown" ? DropdownMenuItem : ContextMenuItem
  const Separator = kind === "dropdown" ? DropdownMenuSeparator : ContextMenuSeparator
  return entries.map(({ action, label, icon: Icon, shortcut, destructive, separated }) => (
    <div key={action} className="contents">
      {separated && <Separator />}
      <Item variant={destructive ? "destructive" : "default"} onSelect={() => onAction(action)}>
        <Icon aria-hidden />
        {label}
        {shortcut && (
          <span className="ml-auto pl-4 text-xs tracking-wide text-muted-foreground">
            {shortcut}
          </span>
        )}
      </Item>
    </div>
  ))
}

/** Drag payload types for moving items onto folders. */
export const DRAG_FILE = "application/x-stratus-file"
export const DRAG_FOLDER = "application/x-stratus-folder"
