import { DomainError } from "@/lib/result"
import { randomId, signToken, verifyToken } from "@/lib/signing"

import { queryFiles, summarizeUsage } from "../in-memory-query"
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
  NewSession,
  NewShareRecord,
  ShareRecord,
  ShareRepository,
  UserProfile,
  UserRepository,
} from "../types"
import { DEMO_MEMORY_LIMIT_BYTES, type DemoStore, getDemoStore } from "./store"

const CODE_TTL_MS = 15 * 60_000
const MAX_CODE_ATTEMPTS = 5
const SESSION_TTL_MS = 30 * 24 * 60 * 60_000

type DemoSessionPayload = { sub: string; email: string; name?: string; sid: string; exp: number }

function sixDigitCode(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000
  return n.toString().padStart(6, "0")
}

function hexId(bytes = 10): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("")
}

export class DemoAuth implements AuthPort {
  constructor(
    private store: DemoStore,
    private secret: string,
    private now: () => number = Date.now,
  ) {}

  async sendEmailCode(email: string) {
    const existing = [...this.store.users.values()].find((u) => u.email === email)
    const tokenId = `demo${hexId()}`
    const code = sixDigitCode()
    this.store.codes.set(tokenId, {
      email,
      accountId: existing?.accountId ?? `acct${hexId(8)}`,
      code,
      expiresAt: this.now() + CODE_TTL_MS,
      attempts: 0,
    })
    return { tokenId, demoCode: code }
  }

  async verifyEmailCode(tokenId: string, code: string): Promise<NewSession> {
    const pending = this.store.codes.get(tokenId)
    if (!pending || pending.expiresAt <= this.now()) {
      this.store.codes.delete(tokenId)
      throw new DomainError("INVALID_CODE", "This code has expired. Request a new one.")
    }
    pending.attempts += 1
    if (pending.attempts > MAX_CODE_ATTEMPTS) {
      this.store.codes.delete(tokenId)
      throw new DomainError("INVALID_CODE", "Too many wrong codes. Request a new one.")
    }
    if (pending.code !== code) {
      throw new DomainError(
        "INVALID_CODE",
        "That code doesn't match. Check the email and try again.",
      )
    }
    this.store.codes.delete(tokenId)
    const account: Account = { accountId: pending.accountId, email: pending.email }
    return { sessionSecret: await this.mintSession(account), account }
  }

  /** Demo-only: create a session without a code (used by "Explore the demo"). */
  async mintSession(account: Account): Promise<string> {
    const payload: DemoSessionPayload = {
      sub: account.accountId,
      email: account.email,
      name: account.name,
      sid: randomId(12),
      exp: this.now() + SESSION_TTL_MS,
    }
    return signToken(payload, this.secret)
  }

  async getAccount(sessionSecret: string): Promise<Account | null> {
    const payload = await verifyToken<DemoSessionPayload>(sessionSecret, this.secret, this.now())
    if (!payload || this.store.revokedSessions.has(payload.sid)) return null
    return { accountId: payload.sub, email: payload.email, name: payload.name }
  }

  async endSession(sessionSecret: string) {
    const payload = await verifyToken<DemoSessionPayload>(sessionSecret, this.secret, this.now())
    if (payload) this.store.revokedSessions.add(payload.sid)
  }
}

export class DemoUsers implements UserRepository {
  constructor(
    private store: DemoStore,
    private now: () => number = Date.now,
  ) {}

  async findByEmail(email: string) {
    return [...this.store.users.values()].find((u) => u.email === email) ?? null
  }

  async findByAccountId(accountId: string) {
    return this.store.users.get(accountId) ?? null
  }

  async create(input: { accountId: string; email: string; fullName: string }) {
    if (await this.findByEmail(input.email)) {
      throw new DomainError("CONFLICT", "An account with this email already exists.")
    }
    const profile: UserProfile = {
      id: `user${hexId(8)}`,
      accountId: input.accountId,
      email: input.email,
      fullName: input.fullName,
      avatarUrl: null,
      createdAt: new Date(this.now()).toISOString(),
    }
    this.store.users.set(profile.accountId, profile)
    return profile
  }
}

export class DemoFiles implements FileRepository {
  constructor(
    private store: DemoStore,
    private now: () => number = Date.now,
  ) {}

  async list(query: FileQuery) {
    return queryFiles(this.store.files.values(), query).map((f) => ({ ...f }))
  }

  async get(id: string) {
    const file = this.store.files.get(id)
    return file ? { ...file } : null
  }

  async create(input: NewFileRecord & { id?: string }) {
    const at = new Date(this.now()).toISOString()
    const record: FileRecord = {
      ...input,
      id: input.id ?? `file${hexId(10)}`,
      trashedAt: null,
      createdAt: at,
      updatedAt: at,
    }
    this.store.files.set(record.id, record)
    return { ...record }
  }

  async update(id: string, patch: Partial<Pick<FileRecord, "name" | "folderId" | "trashedAt">>) {
    const file = this.store.files.get(id)
    if (!file) throw new DomainError("NOT_FOUND", "That file no longer exists.")
    Object.assign(file, patch, { updatedAt: new Date(this.now()).toISOString() })
    return { ...file }
  }

  async delete(id: string) {
    this.store.files.delete(id)
  }

  async usage(ownerId: string) {
    return summarizeUsage([...this.store.files.values()].filter((f) => f.ownerId === ownerId))
  }

  async listTrashedBefore(cutoff: string, limit = 500) {
    return [...this.store.files.values()]
      .filter((f) => f.trashedAt !== null && f.trashedAt < cutoff)
      .slice(0, limit)
      .map((f) => ({ ...f }))
  }
}

export class DemoFolders implements FolderRepository {
  constructor(
    private store: DemoStore,
    private now: () => number = Date.now,
  ) {}

  async listByOwner(ownerId: string) {
    return [...this.store.folders.values()]
      .filter((f) => f.ownerId === ownerId)
      .map((f) => ({ ...f }))
  }

  async get(id: string) {
    const folder = this.store.folders.get(id)
    return folder ? { ...folder } : null
  }

  async create(input: { ownerId: string; name: string; parentId: string | null }) {
    const at = new Date(this.now()).toISOString()
    const record: FolderRecord = {
      ...input,
      id: `fold${hexId(10)}`,
      trashedAt: null,
      createdAt: at,
      updatedAt: at,
    }
    this.store.folders.set(record.id, record)
    return { ...record }
  }

  async update(id: string, patch: Partial<Pick<FolderRecord, "name" | "parentId" | "trashedAt">>) {
    const folder = this.store.folders.get(id)
    if (!folder) throw new DomainError("NOT_FOUND", "That folder no longer exists.")
    Object.assign(folder, patch, { updatedAt: new Date(this.now()).toISOString() })
    return { ...folder }
  }

  async delete(id: string) {
    this.store.folders.delete(id)
  }

  async listTrashedBefore(cutoff: string, limit = 500) {
    return [...this.store.folders.values()]
      .filter((f) => f.trashedAt !== null && f.trashedAt < cutoff)
      .slice(0, limit)
      .map((f) => ({ ...f }))
  }
}

export class DemoShares implements ShareRepository {
  constructor(
    private store: DemoStore,
    private now: () => number = Date.now,
  ) {}

  private where(test: (s: ShareRecord) => boolean) {
    return [...this.store.shares.values()]
      .filter(test)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((s) => ({ ...s }))
  }

  async get(id: string) {
    const share = this.store.shares.get(id)
    return share ? { ...share } : null
  }

  async listByFile(fileId: string) {
    return this.where((s) => s.fileId === fileId)
  }

  async listByOwner(ownerId: string) {
    return this.where((s) => s.ownerId === ownerId)
  }

  async listByRecipient(email: string) {
    return this.where((s) => s.recipientEmail === email)
  }

  async create(input: NewShareRecord) {
    const record: ShareRecord = {
      ...input,
      id: `shr${hexId(10)}`,
      createdAt: new Date(this.now()).toISOString(),
    }
    this.store.shares.set(record.id, record)
    return { ...record }
  }

  async update(id: string, patch: { expiresAt: string | null }) {
    const share = this.store.shares.get(id)
    if (!share) throw new DomainError("NOT_FOUND", "That share no longer exists.")
    Object.assign(share, patch)
    return { ...share }
  }

  async delete(id: string) {
    this.store.shares.delete(id)
  }

  async deleteByFile(fileId: string) {
    let count = 0
    for (const [id, share] of this.store.shares) {
      if (share.fileId === fileId) {
        this.store.shares.delete(id)
        count += 1
      }
    }
    return count
  }
}

export class DemoBlobs implements BlobStore {
  constructor(private store: DemoStore) {}

  private totalBytes() {
    let total = 0
    for (const blob of this.store.blobs.values()) total += blob.length
    return total
  }

  async put(storageId: string, data: Uint8Array) {
    if (this.totalBytes() + data.length > DEMO_MEMORY_LIMIT_BYTES) {
      throw new DomainError(
        "QUOTA_EXCEEDED",
        "The demo server is out of space. Delete a file or try again later.",
      )
    }
    this.store.blobs.set(storageId, data)
  }

  async stat(storageId: string) {
    const blob = this.store.blobs.get(storageId)
    return blob ? { size: blob.length } : null
  }

  async read(storageId: string, range?: ByteRange) {
    const blob = this.store.blobs.get(storageId)
    if (!blob) return null
    const slice = range ? blob.subarray(range.start, range.end + 1) : blob
    return {
      status: range ? (206 as const) : (200 as const),
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(slice)
          controller.close()
        },
      }),
      size: blob.length,
      length: slice.length,
      range,
    }
  }

  async remove(storageId: string) {
    this.store.blobs.delete(storageId)
  }
}

export type DemoBackend = Backend & { kind: "demo"; auth: DemoAuth }

export class DemoActivity implements ActivityRepository {
  constructor(
    private store: DemoStore,
    private now: () => number = Date.now,
  ) {}

  async record(input: NewActivityRecord) {
    const record: ActivityRecord = {
      ...input,
      id: `act${hexId(10)}`,
      createdAt: new Date(this.now()).toISOString(),
    }
    this.store.activity.push(record)
    return { ...record }
  }

  async listByOwner(ownerId: string, limit: number) {
    return this.store.activity
      .filter((a) => a.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((a) => ({ ...a }))
  }

  async deleteOlderThan(cutoff: string) {
    const before = this.store.activity.length
    this.store.activity = this.store.activity.filter((a) => a.createdAt >= cutoff)
    return before - this.store.activity.length
  }
}

export function createDemoBackend(
  secret: string,
  store: DemoStore = getDemoStore(),
  now: () => number = Date.now,
): DemoBackend {
  return {
    kind: "demo",
    auth: new DemoAuth(store, secret, now),
    users: new DemoUsers(store, now),
    files: new DemoFiles(store, now),
    folders: new DemoFolders(store, now),
    shares: new DemoShares(store, now),
    activity: new DemoActivity(store, now),
    blobs: new DemoBlobs(store),
    // Demo bytes go through our own upload route into memory.
    createUploadTarget: async () => ({ strategy: "server" }),
  }
}
