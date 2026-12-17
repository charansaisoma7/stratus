import type { FileCategory } from "@/lib/file-types"
import type { ActivityAction } from "@/server/adapters/types"

/** The signed-in user as the UI sees it. `id` is the identity account id. */
export type SessionUser = {
  id: string
  name: string
  email: string
  avatarUrl?: string | null
}

/** A file as the UI sees it. Storage internals (bucket ids) stay on the server. */
export type FileItem = {
  id: string
  name: string
  extension: string
  category: FileCategory
  size: number
  ownerId: string
  ownerName: string
  folderId: string | null
  trashedAt: string | null
  createdAt: string
  updatedAt: string
  /** Owner views only: shared with someone, or has a live public link. */
  shared?: boolean
}

// --- Sharing -----------------------------------------------------------------

export type LinkExpiry = "1h" | "1d" | "7d" | "30d"

export type SharePerson = {
  /** Share id: pass it to remove the person. */
  id: string
  email: string
  /** Known once they have an account. */
  name: string | null
  sharedAt: string
}

export type ShareLink = { id: string; url: string; expiresAt: string; expired: boolean }

/** Everything the share dialog shows for one file. */
export type FileSharing = { fileId: string; people: SharePerson[]; link: ShareLink | null }

/**
 * One line of the dashboard feed: something the viewer did, or ("received")
 * a file someone shared with them.
 */
export type ActivityItem = {
  id: string
  action: ActivityAction | "received"
  subjectType: "file" | "folder" | "trash"
  subjectName: string
  count: number
  detail: string | null
  /** Who shared it, for "received". */
  actor: string | null
  at: string
  /** Where the item lives now; null once it's gone. */
  href: string | null
}

/** A file someone shared with the viewer. */
export type IncomingShare = FileItem & { shareId: string; sharedAt: string }

/** One of the viewer's own files that others can open. */
export type OutgoingShare = FileItem & {
  people: number
  link: { expiresAt: string; expired: boolean } | null
}

export type FolderItem = {
  id: string
  name: string
  parentId: string | null
  trashedAt: string | null
  createdAt: string
  updatedAt: string
}

/** A breadcrumb trail entry. The root ("My files") is implied. */
export type Crumb = { id: string; name: string }

/** A folder in the move picker: indented by depth, in tree order. */
export type FolderOption = { id: string; name: string; depth: number; path: string }

export type SearchResults = {
  folders: (FolderItem & { location: string })[]
  files: (FileItem & { location: string })[]
}

export type DateFilter = "any" | "7d" | "30d" | "365d"

export type StorageUsage = {
  used: number
  total: number
  /** Live files by type. */
  byCategory: Record<FileCategory, { bytes: number; count: number }>
  /** Trash still counts toward `used` until it's emptied or purged. */
  trashed: { bytes: number; count: number }
}

export type FileSort =
  "date-desc" | "date-asc" | "name-asc" | "name-desc" | "size-desc" | "size-asc"
