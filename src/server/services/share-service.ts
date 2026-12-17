import { DomainError } from "@/lib/result"
import { signValue, verifyValue } from "@/lib/signing"
import { LINK_EXPIRIES, linkTokenSchema } from "@/lib/validation/shares"
import type {
  FileItem,
  FileSharing,
  IncomingShare,
  LinkExpiry,
  OutgoingShare,
  SessionUser,
  SharePerson,
} from "@/types/domain"

import type { Backend, FileRecord, ShareRecord } from "../adapters/types"
import { activityLogger } from "./activity-service"
import { toFileItem } from "./file-service"

/** Most people one file can be shared with. */
export const MAX_PEOPLE_PER_FILE = 50

const fileNotFound = () => new DomainError("NOT_FOUND", "That file no longer exists.")
const shareNotFound = () => new DomainError("NOT_FOUND", "That share no longer exists.")

/** What a public link resolves to. Expired and missing links are told apart for the visitor. */
export type ResolvedLink =
  | { status: "ok"; share: ShareRecord; file: FileRecord }
  | { status: "expired"; ownerName: string | null }
  | { status: "missing" }

export function createShareService(
  backend: Backend,
  options: { signingSecret: string; appUrl: string; now?: () => number },
) {
  const now = options.now ?? Date.now
  const appUrl = options.appUrl.replace(/\/+$/, "")
  const purpose = (shareId: string) => `share-link:${shareId}`
  const log = activityLogger(backend)
  const fileSubject = (file: FileRecord) =>
    ({ subjectType: "file", subjectId: file.id, subjectName: file.name }) as const

  const isExpired = (share: ShareRecord) =>
    share.expiresAt !== null && Date.parse(share.expiresAt) <= now()

  const expiresAt = (expiry: LinkExpiry) => new Date(now() + LINK_EXPIRIES[expiry].ms).toISOString()

  async function linkToken(shareId: string) {
    return `${shareId}.${await signValue(purpose(shareId), options.signingSecret)}`
  }

  /** A live (not trashed) file the user owns. */
  async function ownedLiveFile(user: SessionUser, fileId: string) {
    const record = await backend.files.get(fileId)
    if (!record || record.ownerId !== user.id || record.trashedAt) throw fileNotFound()
    return record
  }

  async function ownedShare(user: SessionUser, id: string, kind: ShareRecord["kind"]) {
    const share = await backend.shares.get(id)
    if (!share || share.ownerId !== user.id || share.kind !== kind) throw shareNotFound()
    return share
  }

  async function sharingFor(fileId: string): Promise<FileSharing> {
    const shares = await backend.shares.listByFile(fileId)
    const people: SharePerson[] = []
    for (const share of shares) {
      if (share.kind !== "user" || !share.recipientEmail) continue
      const profile = await backend.users.findByEmail(share.recipientEmail)
      people.push({
        id: share.id,
        email: share.recipientEmail,
        name: profile?.fullName ?? null,
        sharedAt: share.createdAt,
      })
    }
    // One link per file; the newest wins if an old one lingers.
    const linkShare = shares.filter((s) => s.kind === "link").at(-1)
    const link = linkShare
      ? {
          id: linkShare.id,
          url: `${appUrl}/s/${await linkToken(linkShare.id)}`,
          expiresAt: linkShare.expiresAt!,
          expired: isExpired(linkShare),
        }
      : null
    return { fileId, people, link }
  }

  return {
    async getSharing(user: SessionUser, fileId: string) {
      await ownedLiveFile(user, fileId)
      return sharingFor(fileId)
    },

    async addPerson(user: SessionUser, fileId: string, email: string) {
      const file = await ownedLiveFile(user, fileId)
      const recipient = email.trim().toLowerCase()
      if (recipient === user.email.toLowerCase()) {
        throw new DomainError("VALIDATION", "That's your own address. You already have access.", {
          fieldErrors: { email: ["That's your own address."] },
        })
      }
      const existing = await backend.shares.listByFile(fileId)
      const people = existing.filter((s) => s.kind === "user")
      if (!people.some((s) => s.recipientEmail === recipient)) {
        if (people.length >= MAX_PEOPLE_PER_FILE) {
          throw new DomainError(
            "VALIDATION",
            `A file can be shared with up to ${MAX_PEOPLE_PER_FILE} people. Use a link instead.`,
          )
        }
        await backend.shares.create({
          fileId,
          ownerId: user.id,
          kind: "user",
          recipientEmail: recipient,
          expiresAt: null,
        })
        await log(user, { action: "share", ...fileSubject(file), detail: recipient })
      }
      return sharingFor(fileId)
    },

    /** The owner removes someone, or a recipient removes a file shared with them. */
    async removePerson(user: SessionUser, shareId: string) {
      const share = await backend.shares.get(shareId)
      const allowed =
        share?.kind === "user" &&
        (share.ownerId === user.id || share.recipientEmail === user.email.toLowerCase())
      if (!share || !allowed) throw shareNotFound()
      await backend.shares.delete(share.id)
      const file = await backend.files.get(share.fileId)
      if (file) {
        // The owner sees who lost access; a recipient who leaves sees no address.
        const byOwner = share.ownerId === user.id
        await log(user, {
          action: "unshare",
          ...fileSubject(file),
          detail: byOwner ? share.recipientEmail : null,
        })
      }
      return { fileId: share.fileId }
    },

    /** A fresh link (new id, so new URL) replacing any earlier one. */
    async createLink(user: SessionUser, fileId: string, expiry: LinkExpiry) {
      const file = await ownedLiveFile(user, fileId)
      for (const old of await backend.shares.listByFile(fileId)) {
        if (old.kind === "link") await backend.shares.delete(old.id)
      }
      await backend.shares.create({
        fileId,
        ownerId: user.id,
        kind: "link",
        recipientEmail: null,
        expiresAt: expiresAt(expiry),
      })
      await log(user, { action: "link_create", ...fileSubject(file), detail: expiry })
      return sharingFor(fileId)
    },

    /** Keep the same URL, counting the new expiry from now. Also revives an expired link. */
    async setLinkExpiry(user: SessionUser, shareId: string, expiry: LinkExpiry) {
      const share = await ownedShare(user, shareId, "link")
      const file = await ownedLiveFile(user, share.fileId)
      await backend.shares.update(share.id, { expiresAt: expiresAt(expiry) })
      await log(user, { action: "link_update", ...fileSubject(file), detail: expiry })
      return sharingFor(share.fileId)
    },

    async revokeLink(user: SessionUser, shareId: string) {
      const share = await ownedShare(user, shareId, "link")
      await backend.shares.delete(share.id)
      const file = await backend.files.get(share.fileId)
      if (file) await log(user, { action: "link_revoke", ...fileSubject(file) })
      return sharingFor(share.fileId)
    },

    /** Files shared with the user's email, newest share first. Trashed files are hidden. */
    async sharedWithMe(user: SessionUser): Promise<IncomingShare[]> {
      const shares = await backend.shares.listByRecipient(user.email.toLowerCase())
      const seen = new Set<string>()
      const items: IncomingShare[] = []
      for (const share of [...shares].reverse()) {
        if (share.kind !== "user" || seen.has(share.fileId)) continue
        seen.add(share.fileId)
        const record = await backend.files.get(share.fileId)
        if (!record || record.trashedAt || record.ownerId === user.id) continue
        items.push({ ...toFileItem(record), shareId: share.id, sharedAt: share.createdAt })
      }
      return items
    },

    /** The user's live files that someone else can open. */
    async sharedByMe(user: SessionUser): Promise<OutgoingShare[]> {
      const byFile = new Map<string, ShareRecord[]>()
      for (const share of await backend.shares.listByOwner(user.id)) {
        byFile.set(share.fileId, [...(byFile.get(share.fileId) ?? []), share])
      }
      const items: OutgoingShare[] = []
      for (const [fileId, shares] of byFile) {
        const record = await backend.files.get(fileId)
        if (!record || record.trashedAt || record.ownerId !== user.id) continue
        const link = shares.filter((s) => s.kind === "link").at(-1)
        items.push({
          ...toFileItem(record),
          people: shares.filter((s) => s.kind === "user").length,
          link: link ? { expiresAt: link.expiresAt!, expired: isExpired(link) } : null,
        })
      }
      return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },

    /** Flag owner files that are shared with someone or have a working link. */
    async markShared<T extends FileItem>(user: SessionUser, files: T[]): Promise<T[]> {
      if (files.length === 0) return files
      const active = new Set(
        (await backend.shares.listByOwner(user.id))
          .filter((s) => s.kind === "user" || !isExpired(s))
          .map((s) => s.fileId),
      )
      return files.map((f) => (active.has(f.id) ? { ...f, shared: true } : f))
    },

    linkToken,

    /**
     * Check a public link. The signature is verified before any lookup, so
     * guessed or tampered tokens never reach the database.
     */
    async resolveLink(token: string): Promise<ResolvedLink> {
      if (!linkTokenSchema.safeParse(token).success) return { status: "missing" }
      const dot = token.lastIndexOf(".")
      const shareId = token.slice(0, dot)
      const signature = token.slice(dot + 1)
      if (!(await verifyValue(purpose(shareId), signature, options.signingSecret))) {
        return { status: "missing" }
      }
      const share = await backend.shares.get(shareId)
      if (!share || share.kind !== "link") return { status: "missing" }
      const file = await backend.files.get(share.fileId)
      if (!file || file.trashedAt) return { status: "missing" }
      if (isExpired(share)) return { status: "expired", ownerName: file.ownerName }
      return { status: "ok", share, file }
    },
  }
}

export type ShareService = ReturnType<typeof createShareService>
