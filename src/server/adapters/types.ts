import type { FileCategory } from "@/lib/file-types"
import type { FileSort } from "@/types/domain"

/**
 * Backend ports. Services depend only on these interfaces; `appwrite/` and
 * `demo/` implement them. Swapping the backend means writing one more adapter.
 *
 * Adapters throw `DomainError` for expected failures (bad code, conflict,
 * rate limit) so services never see vendor-specific exceptions.
 */

export type Account = {
  /** Identity-provider account id (Appwrite user $id). */
  accountId: string
  email: string
  name?: string
}

export type UserProfile = {
  id: string
  accountId: string
  email: string
  fullName: string
  avatarUrl: string | null
  createdAt: string
}

export type EmailCodeChallenge = {
  /** Pass back to `verifyEmailCode`. */
  tokenId: string
  /** Demo mode only: no email is sent, so the UI shows the code. */
  demoCode?: string
}

export type NewSession = { sessionSecret: string; account: Account }

export interface AuthPort {
  sendEmailCode(email: string): Promise<EmailCodeChallenge>
  verifyEmailCode(tokenId: string, code: string): Promise<NewSession>
  /** Resolves a session secret to its account, or null when invalid or expired. */
  getAccount(sessionSecret: string): Promise<Account | null>
  endSession(sessionSecret: string): Promise<void>
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserProfile | null>
  findByAccountId(accountId: string): Promise<UserProfile | null>
  create(input: { accountId: string; email: string; fullName: string }): Promise<UserProfile>
}

export interface Backend {
  kind: "appwrite" | "demo"
  auth: AuthPort
  users: UserRepository
  files: FileRepository
  folders: FolderRepository
  shares: ShareRepository
  activity: ActivityRepository
  blobs: BlobStore
  /** Prepare the browser to upload `storageId` on behalf of `accountId`. */
  createUploadTarget(accountId: string, storageId: string): Promise<UploadTarget>
}

// ---------------------------------------------------------------------------
// Files

export type FileRecord = {
  id: string
  ownerId: string
  ownerName: string
  name: string
  extension: string
  category: FileCategory
  size: number
  /** Id of the bytes in the blob store (Appwrite bucket file id). */
  storageId: string
  folderId: string | null
  trashedAt: string | null
  createdAt: string
  updatedAt: string
}

export type NewFileRecord = Omit<FileRecord, "id" | "createdAt" | "updatedAt" | "trashedAt">

export type FileQuery = {
  ownerId: string
  category?: FileCategory
  /** undefined: any folder; null: root only. */
  folderId?: string | null
  /** Files directly inside any of these folders (max 100 ids). */
  folderIds?: string[]
  /** false/undefined: live files only; true: trashed only; "any": both. */
  trashed?: boolean | "any"
  search?: string
  /** ISO timestamp: only files created after it. */
  createdAfter?: string
  sort?: FileSort
  limit?: number
}

export type UsageSummary = {
  bytes: number
  count: number
  /** Live files by type. */
  byCategory: Record<FileCategory, { bytes: number; count: number }>
  /** Files in the trash: counted in `bytes` until purged. */
  trashed: { bytes: number; count: number }
}

export interface FileRepository {
  list(query: FileQuery): Promise<FileRecord[]>
  get(id: string): Promise<FileRecord | null>
  create(input: NewFileRecord & { id?: string }): Promise<FileRecord>
  update(
    id: string,
    patch: Partial<Pick<FileRecord, "name" | "folderId" | "trashedAt">>,
  ): Promise<FileRecord>
  delete(id: string): Promise<void>
  /** Every file the owner stores, trashed included: trash still counts toward quota. */
  usage(ownerId: string): Promise<UsageSummary>
  /** Trashed files, across all owners, trashed before `cutoff` (ISO). For auto-purge. */
  listTrashedBefore(cutoff: string, limit?: number): Promise<FileRecord[]>
}

// ---------------------------------------------------------------------------
// Folders

export type FolderRecord = {
  id: string
  ownerId: string
  name: string
  parentId: string | null
  trashedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface FolderRepository {
  /** Every folder the owner has, trashed included. Folder trees are small. */
  listByOwner(ownerId: string): Promise<FolderRecord[]>
  get(id: string): Promise<FolderRecord | null>
  create(input: { ownerId: string; name: string; parentId: string | null }): Promise<FolderRecord>
  update(
    id: string,
    patch: Partial<Pick<FolderRecord, "name" | "parentId" | "trashedAt">>,
  ): Promise<FolderRecord>
  delete(id: string): Promise<void>
  listTrashedBefore(cutoff: string, limit?: number): Promise<FolderRecord[]>
}

// ---------------------------------------------------------------------------
// Shares

export type ShareRecord = {
  id: string
  fileId: string
  /** Who shared it. */
  ownerId: string
  /** `user`: one person by email. `link`: anyone holding the signed link. */
  kind: "user" | "link"
  /** Lowercased; `user` shares only. */
  recipientEmail: string | null
  /** Required for links, null for people. */
  expiresAt: string | null
  createdAt: string
}

export type NewShareRecord = Omit<ShareRecord, "id" | "createdAt">

export interface ShareRepository {
  get(id: string): Promise<ShareRecord | null>
  listByFile(fileId: string): Promise<ShareRecord[]>
  listByOwner(ownerId: string): Promise<ShareRecord[]>
  listByRecipient(email: string): Promise<ShareRecord[]>
  create(input: NewShareRecord): Promise<ShareRecord>
  update(id: string, patch: { expiresAt: string | null }): Promise<ShareRecord>
  delete(id: string): Promise<void>
  /** Remove every share of a file (it was deleted for good). Returns how many. */
  deleteByFile(fileId: string): Promise<number>
}

// ---------------------------------------------------------------------------
// Activity

export const ACTIVITY_ACTIONS = [
  "upload",
  "rename",
  "move",
  "trash",
  "restore",
  "delete",
  "empty_trash",
  "folder_create",
  "share",
  "unshare",
  "link_create",
  "link_update",
  "link_revoke",
] as const

export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number]

/** One line in a user's own history. Append-only; old rows are purged. */
export type ActivityRecord = {
  id: string
  /** Whose feed it appears in: the user who acted. */
  ownerId: string
  action: ActivityAction
  subjectType: "file" | "folder" | "trash"
  /** Null when the action covered several items or the whole trash. */
  subjectId: string | null
  /** Name at the time, so the feed still reads after a rename or delete. */
  subjectName: string
  /** How many items the action covered (moving 3 files, emptying the trash). */
  count: number
  /** Old name, destination folder, recipient or link expiry, by action. */
  detail: string | null
  createdAt: string
}

export type NewActivityRecord = Omit<ActivityRecord, "id" | "createdAt">

export interface ActivityRepository {
  record(input: NewActivityRecord): Promise<ActivityRecord>
  /** Newest first. */
  listByOwner(ownerId: string, limit: number): Promise<ActivityRecord[]>
  /** Delete rows created before `cutoff` (ISO). Returns how many. */
  deleteOlderThan(cutoff: string): Promise<number>
}

// ---------------------------------------------------------------------------
// Blobs

export type ByteRange = { start: number; end: number }

export type BlobRead = {
  status: 200 | 206
  body: ReadableStream<Uint8Array>
  /** Full object size. */
  size: number
  /** Bytes in this response. */
  length: number
  range?: ByteRange
}

export interface BlobStore {
  /** Server-side write (demo mode; Appwrite uploads go browser -> bucket directly). */
  put(storageId: string, data: Uint8Array): Promise<void>
  /** `permissions` lets the service confirm who created a directly-uploaded object. */
  stat(storageId: string): Promise<{ size: number; permissions?: string[] } | null>
  /** Range is already validated against `size` by the caller. */
  read(storageId: string, range?: ByteRange): Promise<BlobRead | null>
  remove(storageId: string): Promise<void>
}

/** Where the browser should send bytes for a new upload. */
export type UploadTarget =
  | { strategy: "server" }
  | {
      strategy: "appwrite"
      endpoint: string
      projectId: string
      bucketId: string
      /** Short-lived, user-scoped JWT (never the API key). */
      jwt: string
    }
