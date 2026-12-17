import { FILE_CATEGORIES } from "@/lib/file-types"
import type { FileSort } from "@/types/domain"

import type { FileQuery, FileRecord, UsageSummary } from "./types"

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })

export function compareFiles(sort: FileSort) {
  return (a: FileRecord, b: FileRecord): number => {
    switch (sort) {
      case "date-asc":
        return a.createdAt.localeCompare(b.createdAt)
      case "name-asc":
        return collator.compare(a.name, b.name)
      case "name-desc":
        return collator.compare(b.name, a.name)
      case "size-desc":
        return b.size - a.size
      case "size-asc":
        return a.size - b.size
      case "date-desc":
      default:
        return b.createdAt.localeCompare(a.createdAt)
    }
  }
}

/** Reference implementation of FileQuery semantics, used by the demo adapter. */
export function queryFiles(records: Iterable<FileRecord>, query: FileQuery): FileRecord[] {
  const search = query.search?.trim().toLowerCase()
  const result = [...records].filter(
    (f) =>
      f.ownerId === query.ownerId &&
      (query.trashed === "any" || (query.trashed ? f.trashedAt !== null : f.trashedAt === null)) &&
      (query.category === undefined || f.category === query.category) &&
      (query.folderId === undefined || f.folderId === query.folderId) &&
      (query.folderIds === undefined ||
        (f.folderId !== null && query.folderIds.includes(f.folderId))) &&
      (query.createdAfter === undefined || f.createdAt > query.createdAfter) &&
      (!search || f.name.toLowerCase().includes(search)),
  )
  result.sort(compareFiles(query.sort ?? "date-desc"))
  return query.limit ? result.slice(0, query.limit) : result
}

export function summarizeUsage(records: Iterable<FileRecord>): UsageSummary {
  const byCategory = Object.fromEntries(
    FILE_CATEGORIES.map((c) => [c, { bytes: 0, count: 0 }]),
  ) as UsageSummary["byCategory"]
  const trashed = { bytes: 0, count: 0 }
  let bytes = 0
  let count = 0
  for (const f of records) {
    bytes += f.size
    count += 1
    // Trashed files still take space, but belong to the trash, not a type.
    const bucket = f.trashedAt ? trashed : byCategory[f.category]
    bucket.bytes += f.size
    bucket.count += 1
  }
  return { bytes, count, byCategory, trashed }
}
