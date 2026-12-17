import {
  FolderInput,
  FolderPlus,
  History,
  Inbox,
  Link2,
  Link2Off,
  Pencil,
  RotateCcw,
  Timer,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  XCircle,
  type LucideIcon,
} from "lucide-react"
import Link from "next/link"

import { formatDateTime, formatRelative } from "@/lib/format"
import { LINK_EXPIRIES } from "@/lib/validation/shares"
import type { ActivityItem, LinkExpiry } from "@/types/domain"

const ICONS: Record<ActivityItem["action"], LucideIcon> = {
  upload: Upload,
  rename: Pencil,
  move: FolderInput,
  trash: Trash2,
  restore: RotateCcw,
  delete: XCircle,
  empty_trash: XCircle,
  folder_create: FolderPlus,
  share: UserPlus,
  unshare: UserMinus,
  link_create: Link2,
  link_update: Timer,
  link_revoke: Link2Off,
  received: Inbox,
}

function expiryText(detail: string | null) {
  const expiry = LINK_EXPIRIES[detail as LinkExpiry]
  return expiry ? expiry.label.toLowerCase() : null
}

/** The item's name, linked to where it lives now when it still exists. */
function Subject({ item }: { item: ActivityItem }) {
  if (item.subjectType === "file" && item.count > 1) {
    return <strong className="font-medium">{item.count} files</strong>
  }
  return item.href ? (
    <Link href={item.href} className="font-medium [overflow-wrap:anywhere] hover:underline">
      {item.subjectName}
    </Link>
  ) : (
    <strong className="font-medium [overflow-wrap:anywhere]">{item.subjectName}</strong>
  )
}

function Sentence({ item }: { item: ActivityItem }) {
  const subject = <Subject item={item} />
  const em = (text: string) => <strong className="font-medium">{text}</strong>
  switch (item.action) {
    case "upload":
      return <>Uploaded {subject}</>
    case "rename":
      return (
        <>
          Renamed {item.detail ? em(item.detail) : "an item"} to {subject}
        </>
      )
    case "move":
      return (
        <>
          Moved {subject} to {em(item.detail ?? "a folder")}
        </>
      )
    case "trash":
      return <>Moved {subject} to the trash</>
    case "restore":
      return <>Restored {subject}</>
    case "delete":
      return <>Deleted {subject} for good</>
    case "empty_trash":
      return (
        <>
          Emptied the trash ({item.count} {item.count === 1 ? "item" : "items"})
        </>
      )
    case "folder_create":
      return <>Created the folder {subject}</>
    case "share":
      return (
        <>
          Shared {subject} with {em(item.detail ?? "someone")}
        </>
      )
    case "unshare":
      return item.detail ? (
        <>
          Stopped sharing {subject} with {em(item.detail)}
        </>
      ) : (
        <>Removed {subject} from Shared</>
      )
    case "link_create": {
      const expiry = expiryText(item.detail)
      return (
        <>
          Created a public link to {subject}
          {expiry && <> that works for {expiry}</>}
        </>
      )
    }
    case "link_update": {
      const expiry = expiryText(item.detail)
      return (
        <>
          Changed the link to {subject}
          {expiry && <> to work for {expiry}</>}
        </>
      )
    }
    case "link_revoke":
      return <>Revoked the public link to {subject}</>
    case "received":
      return (
        <>
          {em(item.actor ?? "Someone")} shared {subject} with you
        </>
      )
  }
}

/** The dashboard's recent history: the viewer's own changes and files shared with them. */
export function ActivityFeed({ items, now }: { items: ActivityItem[]; now: number }) {
  return (
    <section aria-labelledby="activity-heading" className="flex flex-col rounded-3xl glass p-6">
      <h2 id="activity-heading" className="text-xl font-semibold">
        Activity
      </h2>
      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
          <History className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-medium">No activity yet</p>
          <p className="max-w-60 text-sm text-muted-foreground">
            Uploads, moves, shares and links you create show up here.
          </p>
        </div>
      ) : (
        <ol className="mt-4 grid gap-1" aria-label="Recent activity">
          {items.map((item) => {
            const Icon = ICONS[item.action]
            return (
              <li key={item.id} className="flex gap-3 rounded-lg py-2">
                <span
                  className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground"
                  aria-hidden
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 text-sm">
                  <p className="leading-snug">
                    <Sentence item={item} />
                  </p>
                  <time
                    dateTime={item.at}
                    title={formatDateTime(item.at)}
                    className="text-xs text-muted-foreground"
                    suppressHydrationWarning
                  >
                    {formatRelative(item.at, now)}
                  </time>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
