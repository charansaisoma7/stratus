import { beforeEach, describe, expect, it } from "vitest"

import { DomainError } from "@/lib/result"
import { signToken } from "@/lib/signing"
import { createDemoBackend } from "@/server/adapters/demo"
import { DEMO_USER, createDemoStore, type DemoStore } from "@/server/adapters/demo/store"
import { createDriveService } from "@/server/services/drive-service"
import { createFileService } from "@/server/services/file-service"
import type { SessionUser } from "@/types/domain"

const SECRET = "unit-test-signing-secret-0123456789abcdef"
const KB = 1024

const ana: SessionUser = { id: "acct-ana", name: "Ana Lima", email: "ana@example.com" }
const ben: SessionUser = { id: "acct-ben", name: "Ben Ito", email: "ben@example.com" }

function setup(options: { quota?: number; max?: number; seed?: boolean } = {}) {
  let clock = Date.parse("2026-12-16T10:00:00Z")
  const now = () => clock
  const store: DemoStore = createDemoStore({ seed: options.seed ?? false, now: clock })
  const backend = createDemoBackend(SECRET, store, now)
  const service = createFileService(backend, {
    quotaBytes: options.quota ?? 100 * KB,
    maxUploadBytes: options.max ?? 50 * KB,
    signingSecret: SECRET,
    now,
  })
  const drive = createDriveService(backend, { now })
  return { store, backend, service, drive, tick: (ms: number) => (clock += ms) }
}

async function expectCode(promise: Promise<unknown>, code: DomainError["code"]) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(DomainError)
  expect((error as DomainError).code).toBe(code)
}

const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill)

async function upload(
  ctx: ReturnType<typeof setup>,
  user: SessionUser,
  name: string,
  size: number,
) {
  const ticket = await ctx.service.createUpload(user, { name, size })
  await ctx.service.receiveBytes(user, ticket.intent, bytes(size))
  return ctx.service.completeUpload(user, ticket.intent)
}

describe("file service: uploads", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("uploads in three steps and records the file", async () => {
    const ticket = await ctx.service.createUpload(ana, { name: "../Plan v2.PDF", size: 2 * KB })
    expect(ticket.target).toEqual({ strategy: "server" })
    expect(ticket.storageId).toMatch(/^[0-9a-f]{20}$/)

    await ctx.service.receiveBytes(ana, ticket.intent, bytes(2 * KB))
    const file = await ctx.service.completeUpload(ana, ticket.intent)

    expect(file).toMatchObject({
      id: ticket.storageId,
      name: "Plan v2.PDF",
      extension: "pdf",
      category: "document",
      size: 2 * KB,
      ownerId: ana.id,
      ownerName: "Ana Lima",
      folderId: null,
    })
    expect(ctx.store.blobs.get(ticket.storageId)?.length).toBe(2 * KB)
  })

  it("rejects disallowed types and oversized files before any bytes move", async () => {
    await expectCode(ctx.service.createUpload(ana, { name: "setup.exe", size: 10 }), "VALIDATION")
    await expectCode(
      ctx.service.createUpload(ana, { name: "big.zip", size: 51 * KB }),
      "VALIDATION",
    )
  })

  it("enforces the storage quota", async () => {
    await upload(ctx, ana, "a.zip", 50 * KB)
    await upload(ctx, ana, "b.zip", 40 * KB)
    await expectCode(
      ctx.service.createUpload(ana, { name: "c.zip", size: 20 * KB }),
      "QUOTA_EXCEEDED",
    )
    // Quota is per user.
    await expect(
      ctx.service.createUpload(ben, { name: "c.zip", size: 20 * KB }),
    ).resolves.toBeTruthy()
  })

  it("re-checks quota on completion and discards the bytes", async () => {
    const first = await ctx.service.createUpload(ana, { name: "a.zip", size: 50 * KB })
    const second = await ctx.service.createUpload(ana, { name: "b.zip", size: 50 * KB })
    await ctx.service.receiveBytes(ana, first.intent, bytes(50 * KB))
    await ctx.service.receiveBytes(ana, second.intent, bytes(50 * KB))
    await ctx.service.completeUpload(ana, first.intent)
    await upload(ctx, ana, "c.txt", 1 * KB)

    await expectCode(ctx.service.completeUpload(ana, second.intent), "QUOTA_EXCEEDED")
    expect(ctx.store.blobs.has(second.storageId)).toBe(false)
  })

  it("refuses bytes that don't match the declared size", async () => {
    const ticket = await ctx.service.createUpload(ana, { name: "a.txt", size: 100 })
    await expectCode(ctx.service.receiveBytes(ana, ticket.intent, bytes(99)), "VALIDATION")
  })

  it("won't complete an upload whose bytes never arrived", async () => {
    const ticket = await ctx.service.createUpload(ana, { name: "a.txt", size: 100 })
    await expectCode(ctx.service.completeUpload(ana, ticket.intent), "VALIDATION")
  })

  it("binds the intent to the user who asked for it", async () => {
    const ticket = await ctx.service.createUpload(ana, { name: "a.txt", size: 100 })
    await expectCode(ctx.service.receiveBytes(ben, ticket.intent, bytes(100)), "FORBIDDEN")
    await ctx.service.receiveBytes(ana, ticket.intent, bytes(100))
    await expectCode(ctx.service.completeUpload(ben, ticket.intent), "FORBIDDEN")
  })

  it("expires intents after 30 minutes and rejects forged ones", async () => {
    const ticket = await ctx.service.createUpload(ana, { name: "a.txt", size: 100 })
    ctx.tick(31 * 60_000)
    await expectCode(ctx.service.receiveBytes(ana, ticket.intent, bytes(100)), "FORBIDDEN")

    const forged = await signToken(
      { sub: ana.id, sid: "x", name: "a.txt", size: 1, folderId: null, exp: Date.now() * 2 },
      "some-other-secret-0123456789abcdefghij",
    )
    await expectCode(ctx.service.receiveBytes(ana, forged, bytes(1)), "FORBIDDEN")
  })

  it("is idempotent when completion is retried", async () => {
    const ticket = await ctx.service.createUpload(ana, { name: "a.txt", size: 100 })
    await ctx.service.receiveBytes(ana, ticket.intent, bytes(100))
    const first = await ctx.service.completeUpload(ana, ticket.intent)
    const again = await ctx.service.completeUpload(ana, ticket.intent)
    expect(again).toEqual(first)
    expect(ctx.store.files.size).toBe(1)
  })
})

describe("file service: file actions", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("renames but keeps the extension", async () => {
    const file = await upload(ctx, ana, "notes.md", 10)
    const renamed = await ctx.service.rename(ana, file.id, "  Meeting notes.html ")
    expect(renamed.name).toBe("Meeting notes.html.md")
    await expectCode(ctx.service.rename(ana, file.id, " / "), "VALIDATION")
  })

  it("hides other users' files behind NOT_FOUND", async () => {
    const file = await upload(ctx, ana, "notes.md", 10)
    await expectCode(ctx.service.rename(ben, file.id, "mine"), "NOT_FOUND")
    await expectCode(ctx.drive.trashFile(ben, file.id), "NOT_FOUND")
    await expectCode(ctx.service.openContent(ben, file.id, null), "NOT_FOUND")
    await expectCode(ctx.service.getOwned(ana, "missing"), "NOT_FOUND")
  })

  it("deletes the row and the bytes once trashed", async () => {
    const file = await upload(ctx, ana, "notes.md", 10)
    await expectCode(ctx.drive.deleteFileForever(ana, file.id), "VALIDATION")
    await ctx.drive.trashFile(ana, file.id)
    await ctx.drive.deleteFileForever(ana, file.id)
    expect(ctx.store.files.has(file.id)).toBe(false)
    expect(ctx.store.blobs.has(file.id)).toBe(false)
    expect((await ctx.service.usage(ana)).used).toBe(0)
  })

  it("lists by category and sorts", async () => {
    await upload(ctx, ana, "b.png", 30)
    ctx.tick(1000)
    await upload(ctx, ana, "a.pdf", 20)
    ctx.tick(1000)
    await upload(ctx, ana, "c.png", 10)
    await upload(ctx, ben, "z.png", 10)

    expect((await ctx.service.list(ana)).map((f) => f.name)).toEqual(["c.png", "a.pdf", "b.png"])
    expect((await ctx.service.list(ana, { category: "image" })).map((f) => f.name)).toEqual([
      "c.png",
      "b.png",
    ])
    expect((await ctx.service.list(ana, { sort: "name-asc" })).map((f) => f.name)).toEqual([
      "a.pdf",
      "b.png",
      "c.png",
    ])
    expect((await ctx.service.list(ana, { sort: "size-desc", limit: 1 }))[0]?.name).toBe("b.png")
  })

  it("summarizes usage by category", async () => {
    await upload(ctx, ana, "a.png", 30)
    await upload(ctx, ana, "b.mp3", 20)
    const usage = await ctx.service.usage(ana)
    expect(usage.used).toBe(50)
    expect(usage.total).toBe(100 * KB)
    expect(usage.byCategory.image).toEqual({ bytes: 30, count: 1 })
    expect(usage.byCategory.media).toEqual({ bytes: 20, count: 1 })
    expect(usage.byCategory.document).toEqual({ bytes: 0, count: 0 })
  })
})

describe("file service: content", () => {
  it("serves full and ranged reads", async () => {
    const ctx = setup()
    const ticket = await ctx.service.createUpload(ana, { name: "a.txt", size: 10 })
    await ctx.service.receiveBytes(
      ana,
      ticket.intent,
      Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
    )
    const file = await ctx.service.completeUpload(ana, ticket.intent)

    const full = await ctx.service.openContent(ana, file.id, null)
    if ("unsatisfiable" in full) throw new Error("expected a body")
    expect(full.read.status).toBe(200)
    expect(full.read.length).toBe(10)

    const part = await ctx.service.openContent(ana, file.id, "bytes=2-4")
    if ("unsatisfiable" in part) throw new Error("expected a body")
    expect(part.read.status).toBe(206)
    expect(part.read.range).toEqual({ start: 2, end: 4 })
    expect([...new Uint8Array(await new Response(part.read.body).arrayBuffer())]).toEqual([2, 3, 4])

    const bad = await ctx.service.openContent(ana, file.id, "bytes=50-")
    expect("unsatisfiable" in bad).toBe(true)
  })
})

describe("demo seed", () => {
  it("gives the demo account real, previewable files", async () => {
    const ctx = setup({ seed: true, quota: 2 * 1024 ** 3 })
    const demo: SessionUser = {
      id: DEMO_USER.accountId,
      name: DEMO_USER.fullName,
      email: DEMO_USER.email,
    }
    const files = await ctx.service.list(demo)
    expect(files.length).toBeGreaterThanOrEqual(8)
    const usage = await ctx.service.usage(demo)
    for (const category of ["document", "image", "media", "other"] as const) {
      expect(usage.byCategory[category].count).toBeGreaterThan(0)
    }

    const head = async (name: string, n: number) => {
      const file = files.find((f) => f.name === name)!
      const opened = await ctx.service.openContent(demo, file.id, `bytes=0-${n - 1}`)
      if ("unsatisfiable" in opened) throw new Error("unsatisfiable")
      return new Uint8Array(await new Response(opened.read.body).arrayBuffer())
    }
    const ascii = (b: Uint8Array) => new TextDecoder().decode(b)
    expect([...(await head("Team offsite.png", 8))]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect(ascii(await head("Q4 roadmap.pdf", 5))).toBe("%PDF-")
    expect(ascii(await head("Focus loop.wav", 4))).toBe("RIFF")
    expect([...(await head("Project assets.zip", 4))]).toEqual([0x50, 0x4b, 0x03, 0x04])
  })

  it("keeps new accounts empty", async () => {
    const ctx = setup({ seed: true })
    expect(await ctx.service.list(ana)).toEqual([])
  })
})
