import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createDemoBackend } from "@/server/adapters/demo"
import { DEMO_USER, createDemoStore } from "@/server/adapters/demo/store"
import {
  ACTIVITY_RETENTION_DAYS,
  FEED_LIMIT,
  createActivityService,
} from "@/server/services/activity-service"
import { createDriveService } from "@/server/services/drive-service"
import { createFileService } from "@/server/services/file-service"
import { createShareService } from "@/server/services/share-service"
import type { SessionUser } from "@/types/domain"

const SECRET = "unit-test-signing-secret-0123456789abcdef"
const DAY = 86_400_000

const ana: SessionUser = { id: "acct-ana", name: "Ana Lima", email: "ana@example.com" }
const ben: SessionUser = { id: "acct-ben", name: "Ben Ito", email: "ben@example.com" }

function setup(seed = false) {
  let clock = Date.parse("2026-12-16T10:00:00Z")
  const now = () => clock
  const store = createDemoStore({ seed, now: clock })
  const backend = createDemoBackend(SECRET, store, now)
  const files = createFileService(backend, {
    quotaBytes: 1024 * 1024,
    maxUploadBytes: 512 * 1024,
    signingSecret: SECRET,
    now,
  })
  const drive = createDriveService(backend, { now })
  const shares = createShareService(backend, {
    signingSecret: SECRET,
    appUrl: "https://s.test",
    now,
  })
  const activity = createActivityService(backend, { now })
  // Each step a second apart, so "newest first" is well defined.
  const step = () => (clock += 1000)

  async function upload(user: SessionUser, name: string, folderId: string | null = null) {
    step()
    const ticket = await files.createUpload(user, { name, size: 4, folderId })
    await files.receiveBytes(user, ticket.intent, new Uint8Array([1, 2, 3, 4]))
    return files.completeUpload(user, ticket.intent)
  }

  /** Ana's own history, oldest first, as compact strings. */
  const history = (user = ana) =>
    store.activity
      .filter((a) => a.ownerId === user.id)
      .map((a) => [a.action, a.subjectName, a.count, a.detail].join("|"))

  return { store, backend, files, drive, shares, activity, upload, step, history, now }
}

describe("activity is recorded for each change", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("logs uploads, renames and folders", async () => {
    const file = await ctx.upload(ana, "draft.txt")
    await ctx.files.rename(ana, file.id, "final")
    await ctx.files.rename(ana, file.id, "final") // unchanged: nothing logged
    const folder = await ctx.drive.createFolder(ana, "Reports", null)
    await ctx.drive.renameFolder(ana, folder.id, "Archive")
    expect(ctx.history()).toEqual([
      "upload|draft.txt|1|",
      "rename|final.txt|1|draft.txt",
      "folder_create|Reports|1|",
      "rename|Archive|1|Reports",
    ])
  })

  it("logs one line per move, with how many files and where to", async () => {
    const folder = await ctx.drive.createFolder(ana, "Q4", null)
    const a = await ctx.upload(ana, "a.txt")
    const b = await ctx.upload(ana, "b.txt")
    const c = await ctx.upload(ana, "c.txt", folder.id)
    ctx.store.activity.length = 0

    await ctx.drive.moveFiles(ana, [a.id, b.id, c.id], folder.id)
    await ctx.drive.moveFiles(ana, [c.id], folder.id) // already there: nothing logged
    await ctx.drive.moveFiles(ana, [a.id], null)
    expect(ctx.history()).toEqual(["move|a.txt|2|Q4", "move|a.txt|1|My files"])
    expect(ctx.store.activity[0]!.subjectId).toBeNull()
    expect(ctx.store.activity[1]!.subjectId).toBe(a.id)
  })

  it("logs trash, restore, delete and emptying the trash", async () => {
    const a = await ctx.upload(ana, "a.txt")
    const b = await ctx.upload(ana, "b.txt")
    const folder = await ctx.drive.createFolder(ana, "Old", null)
    ctx.store.activity.length = 0

    await ctx.drive.trashFile(ana, a.id)
    await ctx.drive.restoreFile(ana, a.id)
    await ctx.drive.trashFile(ana, a.id)
    await ctx.drive.deleteFileForever(ana, a.id)
    await ctx.drive.trashFolder(ana, folder.id)
    await ctx.drive.trashFile(ana, b.id)
    await ctx.drive.emptyTrash(ana)
    await ctx.drive.emptyTrash(ana) // already empty: nothing logged
    expect(ctx.history()).toEqual([
      "trash|a.txt|1|",
      "restore|a.txt|1|",
      "trash|a.txt|1|",
      "delete|a.txt|1|",
      "trash|Old|1|",
      "trash|b.txt|1|",
      "empty_trash|Trash|2|",
    ])
  })

  it("logs sharing; a recipient who leaves never sees the owner's other recipients", async () => {
    const file = await ctx.upload(ana, "plan.pdf")
    const { people } = await ctx.shares.addPerson(ana, file.id, "ben@example.com")
    await ctx.shares.addPerson(ana, file.id, "ben@example.com") // already shared
    const { link } = await ctx.shares.createLink(ana, file.id, "7d")
    await ctx.shares.setLinkExpiry(ana, link!.id, "30d")
    await ctx.shares.revokeLink(ana, link!.id)
    await ctx.shares.removePerson(ben, people[0]!.id)
    expect(ctx.history()).toEqual([
      "upload|plan.pdf|1|",
      "share|plan.pdf|1|ben@example.com",
      "link_create|plan.pdf|1|7d",
      "link_update|plan.pdf|1|30d",
      "link_revoke|plan.pdf|1|",
    ])
    expect(ctx.history(ben)).toEqual(["unshare|plan.pdf|1|"])

    const again = await ctx.shares.addPerson(ana, file.id, "cy@example.com")
    await ctx.shares.removePerson(ana, again.people[0]!.id)
    expect(ctx.history().at(-1)).toBe("unshare|plan.pdf|1|cy@example.com")
  })

  it("keeps the change when history can't be written", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.spyOn(ctx.backend.activity, "record").mockRejectedValue(new Error("db down"))
    const file = await ctx.upload(ana, "kept.txt")
    expect((await ctx.files.list(ana, {})).map((f) => f.id)).toEqual([file.id])
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('could not record "upload"'),
      expect.any(Error),
    )
  })

  it("trims long names to the column size", async () => {
    const folder = await ctx.drive.createFolder(ana, "x".repeat(200), null)
    await ctx.drive.renameFolder(ana, folder.id, "y".repeat(200))
    const row = ctx.store.activity.at(-1)!
    expect(row.subjectName.length).toBeLessThanOrEqual(255)
    expect(row.detail!.length).toBeLessThanOrEqual(255)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })
})

describe("the feed", () => {
  it("is newest first and links to where items live now", async () => {
    const ctx = setup()
    const folder = await ctx.drive.createFolder(ana, "Q4", null)
    const kept = await ctx.upload(ana, "kept.txt", folder.id)
    const binned = await ctx.upload(ana, "binned.txt")
    const gone = await ctx.upload(ana, "gone.txt")
    ctx.step()
    await ctx.drive.trashFile(ana, binned.id)
    ctx.step()
    await ctx.drive.trashFile(ana, gone.id)
    ctx.step()
    await ctx.drive.deleteFileForever(ana, gone.id)

    const feed = await ctx.activity.feed(ana)
    expect(feed.map((i) => `${i.action} ${i.subjectName} -> ${i.href}`)).toEqual([
      "delete gone.txt -> null",
      "trash gone.txt -> null",
      "trash binned.txt -> /trash",
      "upload gone.txt -> null",
      "upload binned.txt -> /trash",
      `upload kept.txt -> /files/folder/${folder.id}?file=${kept.id}`,
      `folder_create Q4 -> /files/folder/${folder.id}`,
    ])
  })

  it("includes files shared with you, but not trashed ones or other people's history", async () => {
    const ctx = setup()
    const plan = await ctx.upload(ben, "plan.pdf")
    const old = await ctx.upload(ben, "old.pdf")
    ctx.step()
    await ctx.shares.addPerson(ben, plan.id, "ANA@example.com")
    ctx.step()
    await ctx.shares.addPerson(ben, old.id, "ana@example.com")
    await ctx.drive.trashFile(ben, old.id)

    const feed = await ctx.activity.feed(ana)
    expect(feed).toEqual([
      expect.objectContaining({
        action: "received",
        subjectName: "plan.pdf",
        actor: "Ben Ito",
        href: "/shared",
      }),
    ])
  })

  it("shows at most FEED_LIMIT lines", async () => {
    const ctx = setup()
    for (let i = 0; i < FEED_LIMIT + 3; i++) await ctx.upload(ana, `f${i}.txt`)
    const feed = await ctx.activity.feed(ana)
    expect(feed).toHaveLength(FEED_LIMIT)
    expect(feed[0]!.subjectName).toBe(`f${FEED_LIMIT + 2}.txt`)
  })

  it("is seeded for the demo account", async () => {
    const ctx = setup(true)
    const mira: SessionUser = {
      id: DEMO_USER.accountId,
      name: DEMO_USER.fullName,
      email: DEMO_USER.email,
    }
    const feed = await ctx.activity.feed(mira)
    expect(feed).toHaveLength(FEED_LIMIT)
    expect(feed[0]).toMatchObject({ action: "share", subjectName: "Q4 roadmap.pdf" })
    expect(feed.some((i) => i.action === "received")).toBe(true)
    // Every seeded line points at something that exists.
    for (const row of ctx.store.activity) {
      if (row.subjectType === "file") expect(ctx.store.files.has(row.subjectId!)).toBe(true)
      if (row.subjectType === "folder") expect(ctx.store.folders.has(row.subjectId!)).toBe(true)
    }
  })
})

describe("retention", () => {
  it(`deletes history older than ${ACTIVITY_RETENTION_DAYS} days`, async () => {
    const ctx = setup()
    await ctx.upload(ana, "old.txt")
    ctx.store.activity[0]!.createdAt = new Date(
      ctx.now() - (ACTIVITY_RETENTION_DAYS + 1) * DAY,
    ).toISOString()
    await ctx.upload(ana, "new.txt")
    expect(await ctx.activity.purgeExpired()).toBe(1)
    expect(ctx.history()).toEqual(["upload|new.txt|1|"])
  })
})
