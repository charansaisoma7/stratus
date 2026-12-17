import "server-only"

import { AppwriteException, ID, Permission, Query, Role, type Models } from "node-appwrite"

import type { FileCategory } from "@/lib/file-types"
import { DomainError } from "@/lib/result"
import type { AppwriteConfig } from "@/server/config"
import type { FileSort } from "@/types/domain"

import type {
  Account,
  ActivityRecord,
  ActivityRepository,
  AuthPort,
  Backend,
  BlobStore,
  ByteRange,
  FileQuery,
  FileRecord,
  FileRepository,
  FolderRecord,
  FolderRepository,
  NewActivityRecord,
  NewFileRecord,
  NewShareRecord,
  ShareRecord,
  ShareRepository,
  NewSession,
  UploadTarget,
  UserProfile,
  UserRepository,
} from "../types"
import { summarizeUsage } from "../in-memory-query"
import { createAdminClient, createSessionClient, mapAppwriteError } from "./client"

type UserRow = Models.Row & {
  accountId: string
  email: string
  fullName: string
  avatarUrl: string | null
}

function toProfile(row: UserRow): UserProfile {
  return {
    id: row.$id,
    accountId: row.accountId,
    email: row.email,
    fullName: row.fullName,
    avatarUrl: row.avatarUrl ?? null,
    createdAt: row.$createdAt,
  }
}

class AppwriteAuth implements AuthPort {
  constructor(private config: AppwriteConfig) {}

  async sendEmailCode(email: string) {
    try {
      const { account } = createAdminClient(this.config)
      // Appwrite creates the account on first use and emails a 6-digit code.
      const token = await account.createEmailToken({ userId: ID.unique(), email })
      return { tokenId: token.$id }
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async verifyEmailCode(tokenId: string, code: string): Promise<NewSession> {
    try {
      const { account, users } = createAdminClient(this.config)
      const session = await account.createSession({ tokenId, secret: code })
      const user = await users.get({ userId: session.userId })
      return {
        sessionSecret: session.secret,
        account: { accountId: user.$id, email: user.email, name: user.name || undefined },
      }
    } catch (error) {
      mapAppwriteError(error, { invalidCodeOn401: true })
    }
  }

  async getAccount(sessionSecret: string): Promise<Account | null> {
    try {
      const { account } = createSessionClient(this.config, sessionSecret)
      const user = await account.get()
      return { accountId: user.$id, email: user.email, name: user.name || undefined }
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 401) return null
      mapAppwriteError(error)
    }
  }

  async endSession(sessionSecret: string) {
    try {
      const { account } = createSessionClient(this.config, sessionSecret)
      await account.deleteSession({ sessionId: "current" })
    } catch {
      // Already expired or revoked: nothing to end.
    }
  }
}

class AppwriteUsers implements UserRepository {
  constructor(private config: AppwriteConfig) {}

  private table() {
    return { databaseId: this.config.databaseId, tableId: this.config.tables.users }
  }

  private async findOne(field: "email" | "accountId", value: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const result = await tablesDB.listRows<UserRow>({
        ...this.table(),
        queries: [Query.equal(field, value), Query.limit(1)],
      })
      const row = result.rows[0]
      return row ? toProfile(row) : null
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  findByEmail(email: string) {
    return this.findOne("email", email)
  }

  findByAccountId(accountId: string) {
    return this.findOne("accountId", accountId)
  }

  async create(input: { accountId: string; email: string; fullName: string }) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const row = await tablesDB.createRow<UserRow>({
        ...this.table(),
        rowId: ID.unique(),
        data: { ...input, avatarUrl: null },
        // Row-level security: only the owner can read their profile.
        permissions: [Permission.read(Role.user(input.accountId))],
      })
      return toProfile(row)
    } catch (error) {
      mapAppwriteError(error)
    }
  }
}

type FileRow = Models.Row & {
  ownerId: string
  ownerName: string
  name: string
  extension: string
  category: FileCategory
  size: number
  storageId: string
  folderId: string | null
  trashedAt: string | null
}

function toFileRecord(row: FileRow): FileRecord {
  return {
    id: row.$id,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    name: row.name,
    extension: row.extension,
    category: row.category,
    size: Number(row.size),
    storageId: row.storageId,
    folderId: row.folderId ?? null,
    trashedAt: row.trashedAt ?? null,
    createdAt: row.$createdAt,
    updatedAt: row.$updatedAt,
  }
}

const SORT_QUERIES: Record<FileSort, string> = {
  "date-desc": Query.orderDesc("$createdAt"),
  "date-asc": Query.orderAsc("$createdAt"),
  "name-asc": Query.orderAsc("name"),
  "name-desc": Query.orderDesc("name"),
  "size-desc": Query.orderDesc("size"),
  "size-asc": Query.orderAsc("size"),
}

const PAGE = 500

class AppwriteFiles implements FileRepository {
  constructor(private config: AppwriteConfig) {}

  private table() {
    return { databaseId: this.config.databaseId, tableId: this.config.tables.files }
  }

  async list(query: FileQuery) {
    if (query.folderIds?.length === 0) return []
    const queries = [
      Query.equal("ownerId", query.ownerId),
      SORT_QUERIES[query.sort ?? "date-desc"],
      Query.limit(Math.min(query.limit ?? PAGE, PAGE)),
    ]
    if (query.trashed === true) queries.push(Query.isNotNull("trashedAt"))
    else if (query.trashed !== "any") queries.push(Query.isNull("trashedAt"))
    if (query.category) queries.push(Query.equal("category", query.category))
    if (query.folderId === null) queries.push(Query.isNull("folderId"))
    else if (query.folderId) queries.push(Query.equal("folderId", query.folderId))
    if (query.folderIds) queries.push(Query.equal("folderId", query.folderIds.slice(0, 100)))
    if (query.createdAfter) queries.push(Query.greaterThan("$createdAt", query.createdAfter))
    if (query.search?.trim()) queries.push(Query.contains("name", query.search.trim()))
    try {
      const { tablesDB } = createAdminClient(this.config)
      const result = await tablesDB.listRows<FileRow>({ ...this.table(), queries })
      return result.rows.map(toFileRecord)
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async get(id: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      return toFileRecord(await tablesDB.getRow<FileRow>({ ...this.table(), rowId: id }))
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return null
      mapAppwriteError(error)
    }
  }

  async create(input: NewFileRecord & { id?: string }) {
    const { id, ...data } = input
    try {
      const { tablesDB } = createAdminClient(this.config)
      const owner = Role.user(input.ownerId)
      const row = await tablesDB.createRow<FileRow>({
        ...this.table(),
        rowId: id ?? ID.unique(),
        data: { ...data, trashedAt: null },
        permissions: [Permission.read(owner), Permission.update(owner), Permission.delete(owner)],
      })
      return toFileRecord(row)
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async update(id: string, patch: Partial<Pick<FileRecord, "name" | "folderId" | "trashedAt">>) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const row = await tablesDB.updateRow<FileRow>({ ...this.table(), rowId: id, data: patch })
      return toFileRecord(row)
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async delete(id: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      await tablesDB.deleteRow({ ...this.table(), rowId: id })
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return
      mapAppwriteError(error)
    }
  }

  async usage(ownerId: string) {
    const rows: FileRecord[] = []
    try {
      const { tablesDB } = createAdminClient(this.config)
      let cursor: string | undefined
      // Page through every row the owner has; only the columns we sum.
      for (;;) {
        const queries = [
          Query.equal("ownerId", ownerId),
          Query.select(["$id", "size", "category", "trashedAt"]),
          Query.orderAsc("$id"),
          Query.limit(PAGE),
        ]
        if (cursor) queries.push(Query.cursorAfter(cursor))
        const page = await tablesDB.listRows<FileRow>({ ...this.table(), queries })
        for (const row of page.rows) {
          rows.push({
            size: Number(row.size),
            category: row.category,
            trashedAt: row.trashedAt ?? null,
          } as FileRecord)
        }
        if (page.rows.length < PAGE) break
        cursor = page.rows.at(-1)!.$id
      }
    } catch (error) {
      mapAppwriteError(error)
    }
    return summarizeUsage(rows)
  }

  async listTrashedBefore(cutoff: string, limit = PAGE) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const page = await tablesDB.listRows<FileRow>({
        ...this.table(),
        queries: [Query.lessThan("trashedAt", cutoff), Query.limit(Math.min(limit, PAGE))],
      })
      return page.rows.map(toFileRecord)
    } catch (error) {
      mapAppwriteError(error)
    }
  }
}

type FolderRow = Models.Row & {
  ownerId: string
  name: string
  parentId: string | null
  trashedAt: string | null
}

function toFolderRecord(row: FolderRow): FolderRecord {
  return {
    id: row.$id,
    ownerId: row.ownerId,
    name: row.name,
    parentId: row.parentId ?? null,
    trashedAt: row.trashedAt ?? null,
    createdAt: row.$createdAt,
    updatedAt: row.$updatedAt,
  }
}

class AppwriteFolders implements FolderRepository {
  constructor(private config: AppwriteConfig) {}

  private table() {
    return { databaseId: this.config.databaseId, tableId: this.config.tables.folders }
  }

  async listByOwner(ownerId: string) {
    const folders: FolderRecord[] = []
    try {
      const { tablesDB } = createAdminClient(this.config)
      let cursor: string | undefined
      for (;;) {
        const queries = [Query.equal("ownerId", ownerId), Query.orderAsc("$id"), Query.limit(PAGE)]
        if (cursor) queries.push(Query.cursorAfter(cursor))
        const page = await tablesDB.listRows<FolderRow>({ ...this.table(), queries })
        folders.push(...page.rows.map(toFolderRecord))
        if (page.rows.length < PAGE) break
        cursor = page.rows.at(-1)!.$id
      }
    } catch (error) {
      mapAppwriteError(error)
    }
    return folders
  }

  async get(id: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      return toFolderRecord(await tablesDB.getRow<FolderRow>({ ...this.table(), rowId: id }))
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return null
      mapAppwriteError(error)
    }
  }

  async create(input: { ownerId: string; name: string; parentId: string | null }) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const owner = Role.user(input.ownerId)
      const row = await tablesDB.createRow<FolderRow>({
        ...this.table(),
        rowId: ID.unique(),
        data: { ...input, trashedAt: null },
        permissions: [Permission.read(owner), Permission.update(owner), Permission.delete(owner)],
      })
      return toFolderRecord(row)
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async update(id: string, patch: Partial<Pick<FolderRecord, "name" | "parentId" | "trashedAt">>) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      return toFolderRecord(
        await tablesDB.updateRow<FolderRow>({ ...this.table(), rowId: id, data: patch }),
      )
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async delete(id: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      await tablesDB.deleteRow({ ...this.table(), rowId: id })
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return
      mapAppwriteError(error)
    }
  }

  async listTrashedBefore(cutoff: string, limit = PAGE) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const page = await tablesDB.listRows<FolderRow>({
        ...this.table(),
        queries: [Query.lessThan("trashedAt", cutoff), Query.limit(Math.min(limit, PAGE))],
      })
      return page.rows.map(toFolderRecord)
    } catch (error) {
      mapAppwriteError(error)
    }
  }
}

type ShareRow = Models.Row & {
  fileId: string
  ownerId: string
  kind: "user" | "link"
  recipientEmail: string | null
  expiresAt: string | null
}

function toShareRecord(row: ShareRow): ShareRecord {
  return {
    id: row.$id,
    fileId: row.fileId,
    ownerId: row.ownerId,
    kind: row.kind,
    recipientEmail: row.recipientEmail ?? null,
    expiresAt: row.expiresAt ?? null,
    createdAt: row.$createdAt,
  }
}

class AppwriteShares implements ShareRepository {
  constructor(private config: AppwriteConfig) {}

  private table() {
    return { databaseId: this.config.databaseId, tableId: this.config.tables.shares }
  }

  /** Every row matching `filter`, oldest first, a page at a time. */
  private async listAll(filter: string) {
    const shares: ShareRecord[] = []
    try {
      const { tablesDB } = createAdminClient(this.config)
      let cursor: string | undefined
      for (;;) {
        const queries = [filter, Query.orderAsc("$createdAt"), Query.limit(PAGE)]
        if (cursor) queries.push(Query.cursorAfter(cursor))
        const page = await tablesDB.listRows<ShareRow>({ ...this.table(), queries })
        shares.push(...page.rows.map(toShareRecord))
        if (page.rows.length < PAGE) break
        cursor = page.rows.at(-1)!.$id
      }
    } catch (error) {
      mapAppwriteError(error)
    }
    return shares
  }

  async get(id: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      return toShareRecord(await tablesDB.getRow<ShareRow>({ ...this.table(), rowId: id }))
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return null
      mapAppwriteError(error)
    }
  }

  listByFile(fileId: string) {
    return this.listAll(Query.equal("fileId", fileId))
  }

  listByOwner(ownerId: string) {
    return this.listAll(Query.equal("ownerId", ownerId))
  }

  listByRecipient(email: string) {
    return this.listAll(Query.equal("recipientEmail", email))
  }

  async create(input: NewShareRecord) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const owner = Role.user(input.ownerId)
      // Rows are read through the server only; the owner may see and remove their own.
      const row = await tablesDB.createRow<ShareRow>({
        ...this.table(),
        rowId: ID.unique(),
        data: input,
        permissions: [Permission.read(owner), Permission.delete(owner)],
      })
      return toShareRecord(row)
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async update(id: string, patch: { expiresAt: string | null }) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      return toShareRecord(
        await tablesDB.updateRow<ShareRow>({ ...this.table(), rowId: id, data: patch }),
      )
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async delete(id: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      await tablesDB.deleteRow({ ...this.table(), rowId: id })
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return
      mapAppwriteError(error)
    }
  }

  async deleteByFile(fileId: string) {
    const shares = await this.listByFile(fileId)
    for (const share of shares) await this.delete(share.id)
    return shares.length
  }
}

class AppwriteBlobs implements BlobStore {
  constructor(private config: AppwriteConfig) {}

  async put(): Promise<void> {
    throw new DomainError("FORBIDDEN", "Uploads go directly to storage in this mode.")
  }

  async stat(storageId: string) {
    try {
      const { storage } = createAdminClient(this.config)
      const file = await storage.getFile({ bucketId: this.config.bucketId, fileId: storageId })
      return { size: file.sizeOriginal, permissions: file.$permissions }
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return null
      mapAppwriteError(error)
    }
  }

  /**
   * Stream bytes straight from Appwrite, forwarding the Range header so large
   * files are never buffered in the function and video can seek.
   */
  async read(storageId: string, range?: ByteRange) {
    const url = `${this.config.endpoint}/storage/buckets/${encodeURIComponent(this.config.bucketId)}/files/${encodeURIComponent(storageId)}/view`
    const headers: Record<string, string> = {
      "X-Appwrite-Project": this.config.projectId,
      "X-Appwrite-Key": this.config.apiKey,
    }
    if (range) headers.Range = `bytes=${range.start}-${range.end}`
    const response = await fetch(url, { headers, cache: "no-store" })
    if (response.status === 404) return null
    if (!response.ok || !response.body) {
      throw new DomainError(
        "UNAVAILABLE",
        "Storage is unreachable right now. Try again in a moment.",
      )
    }
    const contentRange = response.headers.get("content-range")
    const total = contentRange
      ? Number(contentRange.split("/")[1])
      : Number(response.headers.get("content-length"))
    const length = Number(response.headers.get("content-length") ?? total)
    return {
      status: response.status === 206 ? (206 as const) : (200 as const),
      body: response.body,
      size: total,
      length,
      range: response.status === 206 ? range : undefined,
    }
  }

  async remove(storageId: string) {
    try {
      const { storage } = createAdminClient(this.config)
      await storage.deleteFile({ bucketId: this.config.bucketId, fileId: storageId })
    } catch (error) {
      if (error instanceof AppwriteException && error.code === 404) return
      mapAppwriteError(error)
    }
  }
}

type ActivityRow = Models.Row & Omit<ActivityRecord, "id" | "createdAt">

function toActivityRecord(row: ActivityRow): ActivityRecord {
  return {
    id: row.$id,
    ownerId: row.ownerId,
    action: row.action,
    subjectType: row.subjectType,
    subjectId: row.subjectId ?? null,
    subjectName: row.subjectName,
    count: row.count,
    detail: row.detail ?? null,
    createdAt: row.$createdAt,
  }
}

class AppwriteActivity implements ActivityRepository {
  constructor(private config: AppwriteConfig) {}

  private table() {
    return { databaseId: this.config.databaseId, tableId: this.config.tables.activity }
  }

  async record(input: NewActivityRecord) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const row = await tablesDB.createRow<ActivityRow>({
        ...this.table(),
        rowId: ID.unique(),
        data: input,
        // Only the owner may read their history; nobody edits it.
        permissions: [Permission.read(Role.user(input.ownerId))],
      })
      return toActivityRecord(row)
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async listByOwner(ownerId: string, limit: number) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const page = await tablesDB.listRows<ActivityRow>({
        ...this.table(),
        queries: [
          Query.equal("ownerId", ownerId),
          Query.orderDesc("$createdAt"),
          Query.limit(Math.min(limit, PAGE)),
        ],
      })
      return page.rows.map(toActivityRecord)
    } catch (error) {
      mapAppwriteError(error)
    }
  }

  async deleteOlderThan(cutoff: string) {
    try {
      const { tablesDB } = createAdminClient(this.config)
      const { total } = await tablesDB.deleteRows({
        ...this.table(),
        queries: [Query.lessThan("$createdAt", cutoff)],
      })
      return total
    } catch (error) {
      mapAppwriteError(error)
    }
  }
}

export function createAppwriteBackend(config: AppwriteConfig): Backend {
  return {
    kind: "appwrite",
    auth: new AppwriteAuth(config),
    users: new AppwriteUsers(config),
    files: new AppwriteFiles(config),
    folders: new AppwriteFolders(config),
    shares: new AppwriteShares(config),
    activity: new AppwriteActivity(config),
    blobs: new AppwriteBlobs(config),
    async createUploadTarget(accountId: string): Promise<UploadTarget> {
      try {
        const { users } = createAdminClient(config)
        // 15-minute JWT scoped to this user: the browser uploads straight to
        // the bucket (bucket allows create for signed-in users).
        const { jwt } = await users.createJWT({ userId: accountId, duration: 900 })
        return {
          strategy: "appwrite",
          endpoint: config.endpoint,
          projectId: config.projectId,
          bucketId: config.bucketId,
          jwt,
        }
      } catch (error) {
        mapAppwriteError(error)
      }
    },
  }
}
