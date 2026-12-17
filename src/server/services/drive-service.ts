import { sanitizeFolderName } from "@/lib/file-policy"
import type { FileCategory } from "@/lib/file-types"
import { DomainError } from "@/lib/result"
import type {
  Crumb,
  DateFilter,
  FileItem,
  FileSort,
  FolderItem,
  FolderOption,
  SearchResults,
  SessionUser,
} from "@/types/domain"

import type { Backend, FileRecord, FolderRecord } from "../adapters/types"
import { activityLogger } from "./activity-service"
import { toFileItem } from "./file-service"
import { FolderTree } from "./folder-tree"

export const TRASH_RETENTION_DAYS = 30
export const MAX_FOLDER_DEPTH = 20
const DAY = 86_400_000
/** Safety cap on batch loops so a bad adapter can't spin forever. */
const MAX_BATCHES = 200
const FOLDER_ID_CHUNK = 100

const folderNotFound = () =>
  new DomainError("NOT_FOUND", "That folder doesn't exist or is in the trash.")
const fileNotFound = () => new DomainError("NOT_FOUND", "That file doesn't exist or was deleted.")

export function toFolderItem(record: FolderRecord): FolderItem {
  return {
    id: record.id,
    name: record.name,
    parentId: record.parentId,
    trashedAt: record.trashedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })

function sortFolders(folders: FolderRecord[], sort: FileSort) {
  const list = [...folders]
  switch (sort) {
    case "date-desc":
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    case "date-asc":
      return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    case "name-desc":
      return list.sort((a, b) => collator.compare(b.name, a.name))
    default:
      // Folders have no size; size sorts keep them alphabetical.
      return list.sort((a, b) => collator.compare(a.name, b.name))
  }
}

const SINCE_DAYS: Record<DateFilter, number | null> = { any: null, "7d": 7, "30d": 30, "365d": 365 }

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export function createDriveService(backend: Backend, options: { now?: () => number } = {}) {
  const now = options.now ?? Date.now
  const iso = () => new Date(now()).toISOString()
  const log = activityLogger(backend)
  const destination = (tree: FolderTree, folderId: string | null) =>
    folderId ? (tree.get(folderId)?.name ?? "a folder") : "My files"

  async function loadTree(user: SessionUser) {
    const folders = await backend.folders.listByOwner(user.id)
    return new FolderTree(folders.filter((f) => f.ownerId === user.id))
  }

  /** A live (not trashed) folder the user owns. */
  function liveFolder(tree: FolderTree, id: string) {
    const folder = tree.get(id)
    if (!folder || tree.isHidden(id)) throw folderNotFound()
    return folder
  }

  async function ownedFile(user: SessionUser, id: string) {
    const record = await backend.files.get(id)
    if (!record || record.ownerId !== user.id) throw fileNotFound()
    return record
  }

  function assertUniqueName(
    tree: FolderTree,
    parentId: string | null,
    name: string,
    selfId?: string,
  ) {
    const clash = tree
      .childrenOf(parentId)
      .find((f) => f.id !== selfId && f.trashedAt === null && collator.compare(f.name, name) === 0)
    if (clash) {
      throw new DomainError("CONFLICT", `A folder named "${clash.name}" is already here.`, {
        fieldErrors: { name: ["Choose a name that isn't used in this folder."] },
      })
    }
  }

  function freeName(tree: FolderTree, parentId: string | null, name: string) {
    const taken = new Set(
      tree
        .childrenOf(parentId)
        .filter((f) => f.trashedAt === null)
        .map((f) => f.name.toLowerCase()),
    )
    if (!taken.has(name.toLowerCase())) return name
    for (let n = 2; ; n++) {
      const candidate = `${name} (${n})`
      if (!taken.has(candidate.toLowerCase())) return candidate
    }
  }

  async function deleteFileRecord(record: FileRecord) {
    await backend.shares.deleteByFile(record.id)
    await backend.files.delete(record.id)
    try {
      await backend.blobs.remove(record.storageId)
    } catch (error) {
      console.error("[stratus] orphaned blob", record.storageId, error)
    }
  }

  /**
   * Apply `fn` to every file in `folderIds` matching `trashed`, a page at a
   * time. `fn` must change each file so it stops matching (trash, restore,
   * delete), which is what moves the loop forward.
   */
  async function forFilesIn(
    ownerId: string,
    folderIds: string[],
    trashed: boolean | "any",
    fn: (file: FileRecord) => Promise<unknown>,
    filter: (file: FileRecord) => boolean = () => true,
  ) {
    let count = 0
    for (const ids of chunk(folderIds, FOLDER_ID_CHUNK)) {
      for (let batch = 0; batch < MAX_BATCHES; batch++) {
        const files = (await backend.files.list({ ownerId, folderIds: ids, trashed })).filter(
          filter,
        )
        if (files.length === 0) break
        for (const file of files) await fn(file)
        count += files.length
      }
    }
    return count
  }

  async function deleteFolderTree(tree: FolderTree, folder: FolderRecord) {
    const folders = [folder, ...tree.descendantsOf(folder.id)]
    const files = await forFilesIn(
      folder.ownerId,
      folders.map((f) => f.id),
      "any",
      deleteFileRecord,
    )
    // Children before parents.
    for (const f of folders.reverse()) await backend.folders.delete(f.id)
    return { folders: folders.length, files }
  }

  async function purgeOwner(ownerId: string, cutoff: string) {
    const user = { id: ownerId, name: "", email: "" }
    let tree = await loadTree(user)
    let folders = 0
    let files = 0
    for (const folder of [...tree.byId.values()]) {
      if (!folder.trashedAt || folder.trashedAt >= cutoff || !tree.get(folder.id)) continue
      const done = await deleteFolderTree(tree, folder)
      folders += done.folders
      files += done.files
      tree = await loadTree(user)
    }
    const expired = await backend.files.list({ ownerId, trashed: true })
    for (const file of expired) {
      if (file.trashedAt && file.trashedAt < cutoff) {
        await deleteFileRecord(file)
        files += 1
      }
    }
    return { folders, files }
  }

  return {
    loadTree,

    /** Attach a "My files / Folder" location label to each file. */
    async locate(user: SessionUser, files: FileItem[]) {
      const tree = await loadTree(user)
      return files.map((f) => ({ ...f, location: tree.locationOf(f.folderId) }))
    },

    async getFolder(user: SessionUser, id: string): Promise<FolderItem> {
      return toFolderItem(liveFolder(await loadTree(user), id))
    },

    async breadcrumbs(user: SessionUser, folderId: string): Promise<Crumb[]> {
      const tree = await loadTree(user)
      liveFolder(tree, folderId)
      return tree.pathTo(folderId).map((f) => ({ id: f.id, name: f.name }))
    },

    async listFolders(
      user: SessionUser,
      parentId: string | null,
      sort: FileSort = "name-asc",
    ): Promise<FolderItem[]> {
      const tree = await loadTree(user)
      if (parentId) liveFolder(tree, parentId)
      return sortFolders(
        tree.childrenOf(parentId).filter((f) => f.trashedAt === null),
        sort,
      ).map(toFolderItem)
    },

    async folderOptions(user: SessionUser): Promise<FolderOption[]> {
      const tree = await loadTree(user)
      return tree.flatten().map(({ folder, depth }) => ({
        id: folder.id,
        name: folder.name,
        depth,
        path: tree.locationOf(folder.id),
      }))
    },

    /** Throws unless `folderId` is null (root) or a live folder the user owns. */
    async assertFolderTarget(user: SessionUser, folderId: string | null) {
      if (folderId) liveFolder(await loadTree(user), folderId)
    },

    async createFolder(user: SessionUser, rawName: string, parentId: string | null) {
      const name = sanitizeFolderName(rawName)
      if (!name) throw new DomainError("VALIDATION", "Enter a name for the folder.")
      const tree = await loadTree(user)
      if (parentId) {
        liveFolder(tree, parentId)
        if (tree.depthOf(parentId) >= MAX_FOLDER_DEPTH) {
          throw new DomainError("VALIDATION", `Folders can be nested ${MAX_FOLDER_DEPTH} deep.`)
        }
      }
      assertUniqueName(tree, parentId, name)
      const folder = await backend.folders.create({ ownerId: user.id, name, parentId })
      await log(user, {
        action: "folder_create",
        subjectType: "folder",
        subjectId: folder.id,
        subjectName: name,
      })
      return toFolderItem(folder)
    },

    async renameFolder(user: SessionUser, id: string, rawName: string) {
      const name = sanitizeFolderName(rawName)
      if (!name) throw new DomainError("VALIDATION", "Enter a name for the folder.")
      const tree = await loadTree(user)
      const folder = liveFolder(tree, id)
      if (name === folder.name) return toFolderItem(folder)
      assertUniqueName(tree, folder.parentId, name, id)
      const updated = await backend.folders.update(id, { name })
      await log(user, {
        action: "rename",
        subjectType: "folder",
        subjectId: id,
        subjectName: name,
        detail: folder.name,
      })
      return toFolderItem(updated)
    },

    async moveFolder(user: SessionUser, id: string, parentId: string | null) {
      const tree = await loadTree(user)
      const folder = liveFolder(tree, id)
      if (folder.parentId === parentId) return toFolderItem(folder)
      if (parentId) {
        liveFolder(tree, parentId)
        if (tree.isSelfOrDescendant(parentId, id)) {
          throw new DomainError("VALIDATION", "A folder can't be moved into itself.")
        }
        if (tree.depthOf(parentId) + tree.heightOf(id) > MAX_FOLDER_DEPTH) {
          throw new DomainError("VALIDATION", `Folders can be nested ${MAX_FOLDER_DEPTH} deep.`)
        }
      }
      assertUniqueName(tree, parentId, folder.name, id)
      const updated = await backend.folders.update(id, { parentId })
      await log(user, {
        action: "move",
        subjectType: "folder",
        subjectId: id,
        subjectName: folder.name,
        detail: destination(tree, parentId),
      })
      return toFolderItem(updated)
    },

    async moveFiles(user: SessionUser, ids: string[], folderId: string | null) {
      const tree = await loadTree(user)
      if (folderId) liveFolder(tree, folderId)
      const records = await Promise.all(ids.map((id) => ownedFile(user, id)))
      if (records.some((r) => r.trashedAt)) {
        throw new DomainError("VALIDATION", "Restore files from the trash before moving them.")
      }
      const moved: FileItem[] = []
      const changed: FileRecord[] = []
      for (const record of records) {
        if (record.folderId === folderId) {
          moved.push(toFileItem(record))
          continue
        }
        moved.push(toFileItem(await backend.files.update(record.id, { folderId })))
        changed.push(record)
      }
      if (changed.length > 0) {
        await log(user, {
          action: "move",
          subjectType: "file",
          subjectId: changed.length === 1 ? changed[0]!.id : null,
          subjectName: changed[0]!.name,
          count: changed.length,
          detail: destination(tree, folderId),
        })
      }
      return moved
    },

    // --- Trash ------------------------------------------------------------

    async trashFile(user: SessionUser, id: string) {
      const record = await ownedFile(user, id)
      if (record.trashedAt) return toFileItem(record)
      const updated = await backend.files.update(id, { trashedAt: iso() })
      await log(user, {
        action: "trash",
        subjectType: "file",
        subjectId: id,
        subjectName: record.name,
      })
      return toFileItem(updated)
    },

    /** Restores to its folder, or to My files when that folder is gone or trashed. */
    async restoreFile(user: SessionUser, id: string) {
      const record = await ownedFile(user, id)
      if (!record.trashedAt) return { file: toFileItem(record), movedToRoot: false }
      const tree = await loadTree(user)
      const folderGone =
        record.folderId !== null && (!tree.get(record.folderId) || tree.isHidden(record.folderId))
      const file = await backend.files.update(id, {
        trashedAt: null,
        ...(folderGone ? { folderId: null } : {}),
      })
      await log(user, {
        action: "restore",
        subjectType: "file",
        subjectId: id,
        subjectName: record.name,
      })
      return { file: toFileItem(file), movedToRoot: folderGone }
    },

    async deleteFileForever(user: SessionUser, id: string) {
      const record = await ownedFile(user, id)
      if (!record.trashedAt) {
        throw new DomainError("VALIDATION", "Move the file to the trash first.")
      }
      await deleteFileRecord(record)
      await log(user, {
        action: "delete",
        subjectType: "file",
        subjectId: id,
        subjectName: record.name,
      })
    },

    /** Trash a folder with everything inside, stamped with one time so it restores as a unit. */
    async trashFolder(user: SessionUser, id: string) {
      const tree = await loadTree(user)
      const folder = liveFolder(tree, id)
      const at = iso()
      const folders = [folder, ...tree.descendantsOf(id).filter((f) => f.trashedAt === null)]
      for (const f of folders) await backend.folders.update(f.id, { trashedAt: at })
      const files = await forFilesIn(
        user.id,
        folders.map((f) => f.id),
        false,
        (file) => backend.files.update(file.id, { trashedAt: at }),
      )
      await log(user, {
        action: "trash",
        subjectType: "folder",
        subjectId: id,
        subjectName: folder.name,
      })
      return { folder: { ...toFolderItem(folder), trashedAt: at }, files }
    },

    async restoreFolder(user: SessionUser, id: string) {
      const tree = await loadTree(user)
      const folder = tree.get(id)
      if (!folder || !folder.trashedAt) throw folderNotFound()
      const stamp = folder.trashedAt
      const parentGone =
        folder.parentId !== null && (!tree.get(folder.parentId) || tree.isHidden(folder.parentId))
      const parentId = parentGone ? null : folder.parentId
      const name = freeName(tree, parentId, folder.name)

      const batch = [folder, ...tree.descendantsOf(id).filter((f) => f.trashedAt === stamp)]
      for (const f of batch) {
        await backend.folders.update(
          f.id,
          f.id === id ? { trashedAt: null, parentId, name } : { trashedAt: null },
        )
      }
      await forFilesIn(
        user.id,
        batch.map((f) => f.id),
        true,
        (file) => backend.files.update(file.id, { trashedAt: null }),
        (file) => file.trashedAt === stamp,
      )
      await log(user, {
        action: "restore",
        subjectType: "folder",
        subjectId: id,
        subjectName: name,
      })
      return { movedToRoot: parentGone, renamed: name !== folder.name ? name : null }
    },

    async deleteFolderForever(user: SessionUser, id: string) {
      const tree = await loadTree(user)
      const folder = tree.get(id)
      if (!folder) throw folderNotFound()
      if (!folder.trashedAt) {
        throw new DomainError("VALIDATION", "Move the folder to the trash first.")
      }
      const done = await deleteFolderTree(tree, folder)
      await log(user, {
        action: "delete",
        subjectType: "folder",
        subjectId: id,
        subjectName: folder.name,
      })
      return done
    },

    /** Items the user trashed directly; their contents come along on restore. */
    async listTrash(user: SessionUser) {
      const tree = await loadTree(user)
      const folders = [...tree.byId.values()]
        .filter(
          (f) =>
            f.trashedAt !== null &&
            !(f.parentId && tree.get(f.parentId) && tree.isHidden(f.parentId)),
        )
        .sort((a, b) => b.trashedAt!.localeCompare(a.trashedAt!))
      const files = (await backend.files.list({ ownerId: user.id, trashed: true }))
        .filter((f) => !(f.folderId && tree.get(f.folderId) && tree.isHidden(f.folderId)))
        .sort((a, b) => b.trashedAt!.localeCompare(a.trashedAt!))
      return {
        folders: folders.map(toFolderItem),
        files: files.map(toFileItem),
        retentionDays: TRASH_RETENTION_DAYS,
      }
    },

    async emptyTrash(user: SessionUser) {
      let tree = await loadTree(user)
      let folders = 0
      let files = 0
      for (const folder of [...tree.byId.values()]) {
        if (!folder.trashedAt || !tree.get(folder.id)) continue
        if (folder.parentId && tree.get(folder.parentId)?.trashedAt) continue
        const done = await deleteFolderTree(tree, folder)
        folders += done.folders
        files += done.files
        tree = await loadTree(user)
      }
      for (let batch = 0; batch < MAX_BATCHES; batch++) {
        const trashed = await backend.files.list({ ownerId: user.id, trashed: true })
        if (trashed.length === 0) break
        for (const file of trashed) await deleteFileRecord(file)
        files += trashed.length
      }
      if (folders + files > 0) {
        await log(user, {
          action: "empty_trash",
          subjectType: "trash",
          subjectName: "Trash",
          count: folders + files,
        })
      }
      return { folders, files }
    },

    /** Remove the user's items trashed more than 30 days ago. */
    async purgeExpiredFor(user: SessionUser) {
      return purgeOwner(user.id, new Date(now() - TRASH_RETENTION_DAYS * DAY).toISOString())
    },

    /** Scheduled job: purge expired trash for every owner. */
    async purgeExpired() {
      const cutoff = new Date(now() - TRASH_RETENTION_DAYS * DAY).toISOString()
      const owners = new Set<string>()
      for (const f of await backend.folders.listTrashedBefore(cutoff)) owners.add(f.ownerId)
      for (const f of await backend.files.listTrashedBefore(cutoff)) owners.add(f.ownerId)
      let folders = 0
      let files = 0
      for (const ownerId of owners) {
        const done = await purgeOwner(ownerId, cutoff)
        folders += done.folders
        files += done.files
      }
      return { owners: owners.size, folders, files }
    },

    // --- Search -----------------------------------------------------------

    async search(
      user: SessionUser,
      input: {
        query: string
        category?: FileCategory
        since?: DateFilter
        sort?: FileSort
        limit?: number
      },
    ): Promise<SearchResults> {
      const query = input.query.trim()
      const limit = input.limit ?? 50
      const days = SINCE_DAYS[input.since ?? "any"]
      const createdAfter = days ? new Date(now() - days * DAY).toISOString() : undefined
      const tree = await loadTree(user)

      const files = (
        await backend.files.list({
          ownerId: user.id,
          search: query || undefined,
          category: input.category,
          createdAfter,
          sort: input.sort ?? "date-desc",
          limit,
        })
      ).filter((f) => !(f.folderId && tree.isHidden(f.folderId)))

      // Folders match by name only; type filters are about files.
      const needle = query.toLowerCase()
      const folders =
        query && !input.category
          ? sortFolders(
              [...tree.byId.values()].filter(
                (f) =>
                  f.name.toLowerCase().includes(needle) &&
                  !tree.isHidden(f.id) &&
                  (!createdAfter || f.createdAt > createdAfter),
              ),
              input.sort ?? "name-asc",
            ).slice(0, limit)
          : []

      return {
        folders: folders.map((f) => ({
          ...toFolderItem(f),
          location: tree.locationOf(f.parentId),
        })),
        files: files.map((f) => ({ ...toFileItem(f), location: tree.locationOf(f.folderId) })),
      }
    },
  }
}

export type DriveService = ReturnType<typeof createDriveService>
