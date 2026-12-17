import { beforeEach, describe, expect, it } from "vitest"

import { DomainError } from "@/lib/result"
import { createDemoBackend } from "@/server/adapters/demo"
import { createDemoStore, DEMO_USER } from "@/server/adapters/demo/store"
import {
  MAX_FOLDER_DEPTH,
  TRASH_RETENTION_DAYS,
  createDriveService,
} from "@/server/services/drive-service"
import { createFileService } from "@/server/services/file-service"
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

  async function upload(user: SessionUser, name: string, folderId: string | null = null) {
    const ticket = await files.createUpload(user, { name, size: 4, folderId })
    await files.receiveBytes(user, ticket.intent, new Uint8Array(4).fill(1))
    return files.completeUpload(user, ticket.intent)
  }

  return { store, files, drive, upload, tick: (ms: number) => (clock += ms) }
}

async function expectCode(promise: Promise<unknown>, code: DomainError["code"], message?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(DomainError)
  expect((error as DomainError).code).toBe(code)
  if (message) expect((error as DomainError).message).toMatch(message)
}

describe("folders", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("creates nested folders with breadcrumbs", async () => {
    const work = await ctx.drive.createFolder(ana, "  Work  ", null)
    const q4 = await ctx.drive.createFolder(ana, "Q4", work.id)
    expect(work.name).toBe("Work")
    expect(await ctx.drive.breadcrumbs(ana, q4.id)).toEqual([
      { id: work.id, name: "Work" },
      { id: q4.id, name: "Q4" },
    ])
    expect((await ctx.drive.listFolders(ana, null)).map((f) => f.name)).toEqual(["Work"])
    expect((await ctx.drive.listFolders(ana, work.id)).map((f) => f.name)).toEqual(["Q4"])
  })

  it("rejects duplicate sibling names, case-insensitively", async () => {
    await ctx.drive.createFolder(ana, "Photos", null)
    await expectCode(ctx.drive.createFolder(ana, "photos", null), "CONFLICT")
    // Same name in another folder, or for another user, is fine.
    const other = await ctx.drive.createFolder(ana, "Other", null)
    await ctx.drive.createFolder(ana, "Photos", other.id)
    await ctx.drive.createFolder(ben, "Photos", null)
  })

  it("rejects empty names and too-deep nesting", async () => {
    await expectCode(ctx.drive.createFolder(ana, " / ", null), "VALIDATION")
    let parent: string | null = null
    for (let i = 0; i < MAX_FOLDER_DEPTH; i++) {
      parent = (await ctx.drive.createFolder(ana, `L${i}`, parent)).id
    }
    await expectCode(ctx.drive.createFolder(ana, "too deep", parent), "VALIDATION", /nested/)
  })

  it("renames and keeps names unique", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    await ctx.drive.createFolder(ana, "B", null)
    expect((await ctx.drive.renameFolder(ana, a.id, "Alpha")).name).toBe("Alpha")
    await expectCode(ctx.drive.renameFolder(ana, a.id, "b"), "CONFLICT")
  })

  it("moves folders but never into themselves", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    const b = await ctx.drive.createFolder(ana, "B", a.id)
    const c = await ctx.drive.createFolder(ana, "C", null)
    await expectCode(ctx.drive.moveFolder(ana, a.id, a.id), "VALIDATION", /into itself/)
    await expectCode(ctx.drive.moveFolder(ana, a.id, b.id), "VALIDATION", /into itself/)
    await ctx.drive.moveFolder(ana, a.id, c.id)
    expect((await ctx.drive.breadcrumbs(ana, b.id)).map((f) => f.name)).toEqual(["C", "A", "B"])
    await ctx.drive.moveFolder(ana, a.id, null)
    expect((await ctx.drive.breadcrumbs(ana, b.id)).map((f) => f.name)).toEqual(["A", "B"])
  })

  it("keeps folders private to their owner", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    await expectCode(ctx.drive.getFolder(ben, a.id), "NOT_FOUND")
    await expectCode(ctx.drive.createFolder(ben, "x", a.id), "NOT_FOUND")
    await expectCode(ctx.drive.renameFolder(ben, a.id, "x"), "NOT_FOUND")
    await expectCode(ctx.drive.trashFolder(ben, a.id), "NOT_FOUND")
    const file = await ctx.upload(ben, "b.txt")
    await expectCode(ctx.drive.moveFiles(ben, [file.id], a.id), "NOT_FOUND")
    await expectCode(ctx.drive.moveFiles(ana, [file.id], a.id), "NOT_FOUND")
  })

  it("lists folder options in tree order with paths", async () => {
    const b = await ctx.drive.createFolder(ana, "B", null)
    await ctx.drive.createFolder(ana, "A", null)
    await ctx.drive.createFolder(ana, "Inner", b.id)
    expect((await ctx.drive.folderOptions(ana)).map((o) => [o.name, o.depth, o.path])).toEqual([
      ["A", 0, "My files / A"],
      ["B", 0, "My files / B"],
      ["Inner", 1, "My files / B / Inner"],
    ])
  })
})

describe("files in folders", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("uploads into a folder and moves files between folders", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    const file = await ctx.upload(ana, "in-a.txt", a.id)
    expect(file.folderId).toBe(a.id)
    expect(await ctx.files.list(ana, { folderId: a.id })).toHaveLength(1)
    expect(await ctx.files.list(ana, { folderId: null })).toHaveLength(0)

    const [moved] = await ctx.drive.moveFiles(ana, [file.id], null)
    expect(moved!.folderId).toBeNull()
    expect(await ctx.files.list(ana, { folderId: null })).toHaveLength(1)
  })

  it("refuses uploads into a trashed folder", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    await ctx.drive.trashFolder(ana, a.id)
    await expectCode(
      ctx.files.createUpload(ana, { name: "x.txt", size: 4, folderId: a.id }),
      "NOT_FOUND",
    )
  })

  it("won't move trashed files", async () => {
    const file = await ctx.upload(ana, "x.txt")
    await ctx.drive.trashFile(ana, file.id)
    await expectCode(ctx.drive.moveFiles(ana, [file.id], null), "VALIDATION")
  })
})

describe("trash", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("trashes and restores a file", async () => {
    const file = await ctx.upload(ana, "x.txt")
    await ctx.drive.trashFile(ana, file.id)
    expect(await ctx.files.list(ana, {})).toHaveLength(0)
    expect((await ctx.drive.listTrash(ana)).files.map((f) => f.id)).toEqual([file.id])
    // Trashed bytes still count toward the quota until purged.
    expect((await ctx.files.usage(ana)).used).toBe(4)

    const restored = await ctx.drive.restoreFile(ana, file.id)
    expect(restored.movedToRoot).toBe(false)
    expect(await ctx.files.list(ana, {})).toHaveLength(1)
  })

  it("restores a file to My files when its folder is gone", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    const file = await ctx.upload(ana, "x.txt", a.id)
    await ctx.drive.trashFile(ana, file.id)
    await ctx.drive.trashFolder(ana, a.id)
    const restored = await ctx.drive.restoreFile(ana, file.id)
    expect(restored).toMatchObject({ movedToRoot: true, file: { folderId: null } })
  })

  it("trashes a folder with everything inside and restores it as a unit", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    const b = await ctx.drive.createFolder(ana, "B", a.id)
    const f1 = await ctx.upload(ana, "one.txt", a.id)
    const f2 = await ctx.upload(ana, "two.txt", b.id)

    const done = await ctx.drive.trashFolder(ana, a.id)
    expect(done.files).toBe(2)
    expect(await ctx.files.list(ana, {})).toHaveLength(0)
    await expectCode(ctx.drive.getFolder(ana, b.id), "NOT_FOUND")

    // Only the top-level folder shows in the trash.
    const trash = await ctx.drive.listTrash(ana)
    expect(trash.folders.map((f) => f.id)).toEqual([a.id])
    expect(trash.files).toEqual([])

    const restored = await ctx.drive.restoreFolder(ana, a.id)
    expect(restored).toEqual({ movedToRoot: false, renamed: null })
    expect((await ctx.files.list(ana, {})).map((f) => f.id).sort()).toEqual([f1.id, f2.id].sort())
    expect((await ctx.drive.breadcrumbs(ana, b.id)).map((f) => f.name)).toEqual(["A", "B"])
  })

  it("leaves items trashed earlier in the trash when their folder is restored", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    const early = await ctx.upload(ana, "early.txt", a.id)
    await ctx.drive.trashFile(ana, early.id)
    ctx.tick(1000)
    await ctx.drive.trashFolder(ana, a.id)
    await ctx.drive.restoreFolder(ana, a.id)
    const trash = await ctx.drive.listTrash(ana)
    expect(trash.files.map((f) => f.id)).toEqual([early.id])
  })

  it("renames a restored folder when its name was reused", async () => {
    const a = await ctx.drive.createFolder(ana, "Photos", null)
    await ctx.drive.trashFolder(ana, a.id)
    await ctx.drive.createFolder(ana, "Photos", null)
    expect(await ctx.drive.restoreFolder(ana, a.id)).toEqual({
      movedToRoot: false,
      renamed: "Photos (2)",
    })
  })

  it("restores a folder to My files when its parent was deleted", async () => {
    const parent = await ctx.drive.createFolder(ana, "Parent", null)
    const child = await ctx.drive.createFolder(ana, "Child", parent.id)
    await ctx.drive.trashFolder(ana, child.id)
    ctx.tick(1000)
    await ctx.drive.trashFolder(ana, parent.id)
    await ctx.drive.deleteFolderForever(ana, parent.id)
    // Child was inside Parent's tree, so it went with it.
    await expectCode(ctx.drive.restoreFolder(ana, child.id), "NOT_FOUND")

    const other = await ctx.drive.createFolder(ana, "Other", null)
    const inner = await ctx.drive.createFolder(ana, "Inner", other.id)
    await ctx.drive.trashFolder(ana, inner.id)
    ctx.tick(1000)
    await ctx.drive.trashFolder(ana, other.id)
    expect(await ctx.drive.restoreFolder(ana, inner.id)).toEqual({
      movedToRoot: true,
      renamed: null,
    })
  })

  it("deletes forever only from the trash, freeing space", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    await ctx.upload(ana, "one.txt", a.id)
    await expectCode(ctx.drive.deleteFolderForever(ana, a.id), "VALIDATION")
    await ctx.drive.trashFolder(ana, a.id)
    expect(await ctx.drive.deleteFolderForever(ana, a.id)).toEqual({ folders: 1, files: 1 })
    expect(ctx.store.blobs.size).toBe(0)
    expect((await ctx.files.usage(ana)).used).toBe(0)
  })

  it("empties the trash", async () => {
    const a = await ctx.drive.createFolder(ana, "A", null)
    await ctx.drive.createFolder(ana, "B", a.id)
    await ctx.upload(ana, "in-a.txt", a.id)
    const loose = await ctx.upload(ana, "loose.txt")
    const kept = await ctx.upload(ana, "kept.txt")
    await ctx.drive.trashFolder(ana, a.id)
    await ctx.drive.trashFile(ana, loose.id)
    expect(await ctx.drive.emptyTrash(ana)).toEqual({ folders: 2, files: 2 })
    expect((await ctx.files.list(ana, {})).map((f) => f.id)).toEqual([kept.id])
    expect(await ctx.drive.listTrash(ana)).toMatchObject({ folders: [], files: [] })
  })

  it(`purges items trashed more than ${TRASH_RETENTION_DAYS} days ago`, async () => {
    const old = await ctx.upload(ana, "old.txt")
    const oldFolder = await ctx.drive.createFolder(ana, "Old", null)
    await ctx.upload(ana, "inside.txt", oldFolder.id)
    const bens = await ctx.upload(ben, "bens.txt")
    await ctx.drive.trashFile(ana, old.id)
    await ctx.drive.trashFolder(ana, oldFolder.id)
    await ctx.drive.trashFile(ben, bens.id)

    ctx.tick((TRASH_RETENTION_DAYS - 1) * DAY)
    const recent = await ctx.upload(ana, "recent.txt")
    await ctx.drive.trashFile(ana, recent.id)
    expect(await ctx.drive.purgeExpired()).toEqual({ owners: 0, folders: 0, files: 0 })

    ctx.tick(2 * DAY)
    expect(await ctx.drive.purgeExpiredFor(ana)).toEqual({ folders: 1, files: 2 })
    expect((await ctx.drive.listTrash(ana)).files.map((f) => f.id)).toEqual([recent.id])
    // Ben's expired file goes in the global run.
    expect(await ctx.drive.purgeExpired()).toEqual({ owners: 1, folders: 0, files: 1 })
    expect(ctx.store.files.has(bens.id)).toBe(false)
  })
})

describe("search", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("finds files and folders by name with their location", async () => {
    const reports = await ctx.drive.createFolder(ana, "Reports", null)
    await ctx.upload(ana, "Q4 report.pdf", reports.id)
    await ctx.upload(ana, "holiday.png")
    await ctx.upload(ben, "report.txt")

    const results = await ctx.drive.search(ana, { query: "REPORT" })
    expect(results.folders.map((f) => [f.name, f.location])).toEqual([["Reports", "My files"]])
    expect(results.files.map((f) => [f.name, f.location])).toEqual([
      ["Q4 report.pdf", "My files / Reports"],
    ])
  })

  it("filters by type and date and skips trashed items", async () => {
    await ctx.upload(ana, "old photo.png")
    ctx.tick(10 * DAY)
    await ctx.upload(ana, "new photo.png")
    const doc = await ctx.upload(ana, "photo notes.txt")
    const hidden = await ctx.drive.createFolder(ana, "Hidden photos", null)
    await ctx.upload(ana, "hidden photo.png", hidden.id)
    await ctx.drive.trashFolder(ana, hidden.id)

    const images = await ctx.drive.search(ana, { query: "photo", category: "image" })
    expect(images.files.map((f) => f.name).sort()).toEqual(["new photo.png", "old photo.png"])
    expect(images.folders).toEqual([])

    const week = await ctx.drive.search(ana, { query: "photo", since: "7d", sort: "name-asc" })
    expect(week.files.map((f) => f.name)).toEqual(["new photo.png", "photo notes.txt"])

    await ctx.drive.trashFile(ana, doc.id)
    const all = await ctx.drive.search(ana, { query: "photo" })
    expect(all.files.map((f) => f.name)).not.toContain("photo notes.txt")
  })
})

describe("demo seed", () => {
  it("has nested folders and one item in the trash", async () => {
    const ctx = setup(true)
    const user: SessionUser = {
      id: DEMO_USER.accountId,
      name: DEMO_USER.fullName,
      email: DEMO_USER.email,
    }
    const root = await ctx.drive.listFolders(user, null)
    expect(root.map((f) => f.name)).toEqual(["Photos", "Projects"])
    const projects = root.find((f) => f.name === "Projects")!
    expect((await ctx.drive.listFolders(user, projects.id)).map((f) => f.name)).toEqual([
      "Q4 planning",
    ])
    const trash = await ctx.drive.listTrash(user)
    expect(trash.files.map((f) => f.name)).toEqual(["Old meeting notes.txt"])
  })
})
