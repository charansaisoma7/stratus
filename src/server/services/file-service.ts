import { buildRenamedFilename, checkUpload } from "@/lib/file-policy"
import { getCategory, getExtension, type FileCategory } from "@/lib/file-types"
import { DomainError } from "@/lib/result"
import { signToken, verifyToken } from "@/lib/signing"
import type { FileItem, FileSort, SessionUser, StorageUsage } from "@/types/domain"

import type { Backend, FileRecord, UploadTarget } from "../adapters/types"
import { parseRange } from "../http-range"
import { activityLogger } from "./activity-service"

export type FileServiceOptions = {
  quotaBytes: number
  maxUploadBytes: number
  signingSecret: string
  now?: () => number
}

/** What the browser needs to send bytes, plus a signed intent to finish with. */
export type UploadTicket = {
  intent: string
  storageId: string
  target: UploadTarget
}

type UploadIntent = {
  sub: string
  sid: string
  name: string
  size: number
  folderId: string | null
  exp: number
}

const INTENT_TTL_MS = 30 * 60_000

export function toFileItem(record: FileRecord): FileItem {
  return {
    id: record.id,
    name: record.name,
    extension: record.extension,
    category: record.category,
    size: record.size,
    ownerId: record.ownerId,
    ownerName: record.ownerName,
    folderId: record.folderId,
    trashedAt: record.trashedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

/** Appwrite-compatible id: 20 hex chars. */
function newStorageId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("")
}

const notFound = () => new DomainError("NOT_FOUND", "That file doesn't exist or was deleted.")

export function createFileService(backend: Backend, options: FileServiceOptions) {
  const now = options.now ?? Date.now
  const log = activityLogger(backend)

  /** Owner-only access. Missing and not-yours look the same, so ids can't be probed. */
  async function getOwned(user: SessionUser, id: string): Promise<FileRecord> {
    const record = await backend.files.get(id)
    if (!record || record.ownerId !== user.id) throw notFound()
    return record
  }

  /**
   * Owner, or someone it's shared with while it isn't in the trash. Anything
   * else is NOT_FOUND, the same as a missing file.
   */
  async function getReadable(user: SessionUser, id: string): Promise<FileRecord> {
    const record = await backend.files.get(id)
    if (!record) throw notFound()
    if (record.ownerId === user.id) return record
    if (!record.trashedAt) {
      const email = user.email.toLowerCase()
      const shares = await backend.shares.listByFile(id)
      if (shares.some((s) => s.kind === "user" && s.recipientEmail === email)) return record
    }
    throw notFound()
  }

  /** Stream a record's bytes; access is the caller's job. */
  async function openRecord(record: FileRecord, rangeHeader: string | null) {
    const range = parseRange(rangeHeader, record.size)
    if (range === "unsatisfiable") return { record, unsatisfiable: true as const }
    const read = await backend.blobs.read(record.storageId, range)
    if (!read) throw notFound()
    return { record, read }
  }

  async function usage(user: SessionUser): Promise<StorageUsage> {
    const summary = await backend.files.usage(user.id)
    return {
      used: summary.bytes,
      total: options.quotaBytes,
      byCategory: summary.byCategory,
      trashed: summary.trashed,
    }
  }

  async function assertQuota(user: SessionUser, incoming: number) {
    const { used } = await usage(user)
    if (used + incoming > options.quotaBytes) {
      throw new DomainError(
        "QUOTA_EXCEEDED",
        "Not enough storage left for this file. Delete files to free up space.",
      )
    }
  }

  /** Trashing a folder stamps everything inside, so a direct check is enough. */
  async function liveFolderId(user: SessionUser, folderId: string) {
    const folder = await backend.folders.get(folderId)
    return folder && folder.ownerId === user.id && !folder.trashedAt ? folder.id : null
  }

  async function readIntent(user: SessionUser, intent: string) {
    const payload = await verifyToken<UploadIntent>(intent, options.signingSecret, now())
    if (!payload || payload.sub !== user.id) {
      throw new DomainError("FORBIDDEN", "This upload expired. Try uploading the file again.")
    }
    return payload
  }

  return {
    getOwned,
    usage,

    async list(
      user: SessionUser,
      query: {
        category?: FileCategory
        folderId?: string | null
        sort?: FileSort
        search?: string
        limit?: number
      } = {},
    ): Promise<FileItem[]> {
      const records = await backend.files.list({ ownerId: user.id, ...query })
      return records.map(toFileItem)
    },

    async rename(user: SessionUser, id: string, newBase: string): Promise<FileItem> {
      const record = await getOwned(user, id)
      const name = buildRenamedFilename(newBase, record.name)
      if (!name) throw new DomainError("VALIDATION", "Enter a name for the file.")
      if (name === record.name) return toFileItem(record)
      const updated = await backend.files.update(id, { name })
      await log(user, {
        action: "rename",
        subjectType: "file",
        subjectId: id,
        subjectName: name,
        detail: record.name,
      })
      return toFileItem(updated)
    },

    /** Step 1: validate, check quota, and hand out an upload target + signed intent. */
    async createUpload(
      user: SessionUser,
      input: { name: string; size: number; folderId?: string | null },
    ): Promise<UploadTicket> {
      const check = checkUpload(input, options.maxUploadBytes)
      if (!check.ok) throw new DomainError("VALIDATION", check.reason)
      if (input.folderId && !(await liveFolderId(user, input.folderId))) {
        throw new DomainError("NOT_FOUND", "That folder doesn't exist or is in the trash.")
      }
      await assertQuota(user, input.size)

      const storageId = newStorageId()
      const target = await backend.createUploadTarget(user.id, storageId)
      const intent = await signToken(
        {
          sub: user.id,
          sid: storageId,
          name: check.name,
          size: input.size,
          folderId: input.folderId ?? null,
          exp: now() + INTENT_TTL_MS,
        } satisfies UploadIntent,
        options.signingSecret,
      )
      return { intent, storageId, target }
    },

    /** Server strategy only: store bytes received by our upload route. */
    async receiveBytes(user: SessionUser, intent: string, bytes: Uint8Array) {
      const payload = await readIntent(user, intent)
      if (bytes.length !== payload.size) {
        throw new DomainError("VALIDATION", "The upload was incomplete. Try again.")
      }
      await backend.blobs.put(payload.sid, bytes)
      return payload
    },

    /**
     * Step 2: confirm the bytes landed, match what was declared and belong to
     * this user, then create the file row. Idempotent on retries.
     */
    async completeUpload(user: SessionUser, intent: string): Promise<FileItem> {
      const payload = await readIntent(user, intent)
      const existing = await backend.files.get(payload.sid)
      if (existing) {
        if (existing.ownerId !== user.id) throw notFound()
        return toFileItem(existing)
      }

      const stat = await backend.blobs.stat(payload.sid)
      if (!stat) throw new DomainError("VALIDATION", "The file didn't finish uploading. Try again.")

      const discard = async (message: string): Promise<never> => {
        await backend.blobs.remove(payload.sid).catch(() => undefined)
        throw new DomainError("VALIDATION", message)
      }
      // Direct uploads: the object must have been created by this user.
      if (stat.permissions && !stat.permissions.includes(`read("user:${user.id}")`)) {
        await discard("This upload doesn't belong to your account.")
      }
      if (stat.size !== payload.size || stat.size > options.maxUploadBytes) {
        await discard("The uploaded file doesn't match what was selected. Try again.")
      }
      try {
        await assertQuota(user, stat.size)
      } catch (error) {
        await backend.blobs.remove(payload.sid).catch(() => undefined)
        throw error
      }

      const record = await backend.files.create({
        id: payload.sid,
        ownerId: user.id,
        ownerName: user.name,
        name: payload.name,
        extension: getExtension(payload.name),
        category: getCategory(payload.name),
        size: stat.size,
        storageId: payload.sid,
        // The folder may have been trashed mid-upload: land in My files instead.
        folderId: payload.folderId ? await liveFolderId(user, payload.folderId) : null,
      })
      await log(user, {
        action: "upload",
        subjectType: "file",
        subjectId: record.id,
        subjectName: record.name,
      })
      return toFileItem(record)
    },

    /** Resolve a byte read for the content route, honouring Range. */
    getReadable,
    openRecord,

    async openContent(user: SessionUser, id: string, rangeHeader: string | null) {
      return openRecord(await getReadable(user, id), rangeHeader)
    },
  }
}

export type FileService = ReturnType<typeof createFileService>
