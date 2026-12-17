import { beforeEach, describe, expect, it } from "vitest"

import { DomainError } from "@/lib/result"
import { signValue } from "@/lib/signing"
import { createDemoBackend } from "@/server/adapters/demo"
import { DEMO_TEAMMATE, DEMO_USER, createDemoStore } from "@/server/adapters/demo/store"
import { createDriveService } from "@/server/services/drive-service"
import { createFileService } from "@/server/services/file-service"
import { MAX_PEOPLE_PER_FILE, createShareService } from "@/server/services/share-service"
import type { SessionUser } from "@/types/domain"

const SECRET = "unit-test-signing-secret-0123456789abcdef"
const HOUR = 3_600_000

const ana: SessionUser = { id: "acct-ana", name: "Ana Lima", email: "ana@example.com" }
const ben: SessionUser = { id: "acct-ben", name: "Ben Ito", email: "Ben@Example.com" }
const cy: SessionUser = { id: "acct-cy", name: "Cy Park", email: "cy@example.com" }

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
    appUrl: "https://stratus.test/",
    now,
  })

  async function upload(user: SessionUser, name: string) {
    const ticket = await files.createUpload(user, { name, size: 4 })
    await files.receiveBytes(user, ticket.intent, new Uint8Array([1, 2, 3, 4]))
    return files.completeUpload(user, ticket.intent)
  }

  return { store, backend, files, drive, shares, upload, tick: (ms: number) => (clock += ms) }
}

async function expectCode(promise: Promise<unknown>, code: DomainError["code"]) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(DomainError)
  expect((error as DomainError).code).toBe(code)
}

const tokenOf = (url: string) => url.split("/s/")[1]!

describe("sharing with people", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("shares by email, case-insensitively and only once", async () => {
    const file = await ctx.upload(ana, "plan.pdf")
    await ctx.shares.addPerson(ana, file.id, "  BEN@example.com ")
    const sharing = await ctx.shares.addPerson(ana, file.id, "ben@example.com")
    expect(sharing.people).toHaveLength(1)
    expect(sharing.people[0]).toMatchObject({ email: "ben@example.com", name: null })
  })

  it("lets the recipient read the bytes but nothing else", async () => {
    const file = await ctx.upload(ana, "plan.pdf")
    await expectCode(ctx.files.openContent(ben, file.id, null), "NOT_FOUND")
    await ctx.shares.addPerson(ana, file.id, "ben@example.com")

    const opened = await ctx.files.openContent(ben, file.id, null)
    if (!opened.read) throw new Error("expected bytes")
    expect(opened.read.length).toBe(4)
    expect((await ctx.shares.sharedWithMe(ben)).map((f) => f.id)).toEqual([file.id])

    // Still the owner's file: no rename, trash or resharing.
    await expectCode(ctx.files.rename(ben, file.id, "mine"), "NOT_FOUND")
    await expectCode(ctx.drive.trashFile(ben, file.id), "NOT_FOUND")
    await expectCode(ctx.shares.addPerson(ben, file.id, "cy@example.com"), "NOT_FOUND")
    await expectCode(ctx.files.openContent(cy, file.id, null), "NOT_FOUND")
  })

  it("hides shared files while they're in the owner's trash", async () => {
    const file = await ctx.upload(ana, "plan.pdf")
    await ctx.shares.addPerson(ana, file.id, "ben@example.com")
    await ctx.drive.trashFile(ana, file.id)
    expect(await ctx.shares.sharedWithMe(ben)).toEqual([])
    await expectCode(ctx.files.openContent(ben, file.id, null), "NOT_FOUND")
    await ctx.drive.restoreFile(ana, file.id)
    expect(await ctx.shares.sharedWithMe(ben)).toHaveLength(1)
  })

  it("refuses your own address and caps people per file", async () => {
    const file = await ctx.upload(ana, "plan.pdf")
    await expectCode(ctx.shares.addPerson(ana, file.id, "ANA@example.com"), "VALIDATION")
    for (let i = 0; i < MAX_PEOPLE_PER_FILE; i++) {
      await ctx.shares.addPerson(ana, file.id, `p${i}@example.com`)
    }
    await expectCode(ctx.shares.addPerson(ana, file.id, "one-more@example.com"), "VALIDATION")
  })

  it("only the owner manages sharing; owner or recipient can remove access", async () => {
    const file = await ctx.upload(ana, "plan.pdf")
    const { people } = await ctx.shares.addPerson(ana, file.id, "ben@example.com")
    const shareId = people[0]!.id
    await expectCode(ctx.shares.getSharing(ben, file.id), "NOT_FOUND")
    await expectCode(ctx.shares.removePerson(cy, shareId), "NOT_FOUND")

    // Ben removes it from his own Shared list.
    await ctx.shares.removePerson(ben, shareId)
    expect(await ctx.shares.sharedWithMe(ben)).toEqual([])
  })

  it("removes shares when the file is deleted for good", async () => {
    const file = await ctx.upload(ana, "plan.pdf")
    await ctx.shares.addPerson(ana, file.id, "ben@example.com")
    await ctx.shares.createLink(ana, file.id, "7d")
    await ctx.drive.trashFile(ana, file.id)
    await ctx.drive.deleteFileForever(ana, file.id)
    expect(ctx.store.shares.size).toBe(0)
  })

  it("marks the owner's shared files and lists them", async () => {
    const a = await ctx.upload(ana, "a.txt")
    const b = await ctx.upload(ana, "b.txt")
    await ctx.upload(ana, "c.txt")
    await ctx.shares.addPerson(ana, a.id, "ben@example.com")
    await ctx.shares.createLink(ana, b.id, "1h")
    const marked = await ctx.shares.markShared(ana, await ctx.files.list(ana, { sort: "name-asc" }))
    expect(marked.map((f) => [f.name, !!f.shared])).toEqual([
      ["a.txt", true],
      ["b.txt", true],
      ["c.txt", false],
    ])
    expect((await ctx.shares.sharedByMe(ana)).map((f) => [f.name, f.people, !!f.link])).toEqual(
      expect.arrayContaining([
        ["a.txt", 1, false],
        ["b.txt", 0, true],
      ]),
    )

    // Expired links no longer count as shared.
    ctx.tick(2 * HOUR)
    const later = await ctx.shares.markShared(ana, await ctx.files.list(ana, {}))
    expect(later.find((f) => f.id === b.id)?.shared).toBeUndefined()
  })
})

describe("public links", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("creates a signed link that resolves to the file", async () => {
    const file = await ctx.upload(ana, "photo.png")
    const { link } = await ctx.shares.createLink(ana, file.id, "7d")
    expect(link).toMatchObject({ expired: false, expiresAt: "2026-12-23T10:00:00.000Z" })
    expect(link!.url).toMatch(/^https:\/\/stratus\.test\/s\/[\w-]+\.[\w-]{43}$/)

    const resolved = await ctx.shares.resolveLink(tokenOf(link!.url))
    expect(resolved.status).toBe("ok")
    if (resolved.status === "ok") expect(resolved.file.id).toBe(file.id)

    // The same URL every time the owner opens the dialog.
    expect((await ctx.shares.getSharing(ana, file.id)).link!.url).toBe(link!.url)
  })

  it("rejects tampered and forged tokens", async () => {
    const file = await ctx.upload(ana, "photo.png")
    const { link } = await ctx.shares.createLink(ana, file.id, "7d")
    const token = tokenOf(link!.url)
    const [id, sig] = token.split(".") as [string, string]
    // The first character is all signature bits, so changing it always breaks it.
    const flipped = (sig.startsWith("A") ? "B" : "A") + sig.slice(1)
    // The last character also carries 2 padding bits: setting one must not
    // give a second working spelling of the same link.
    const last = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    const padded = sig.slice(0, -1) + last[last.indexOf(sig.at(-1)!) + 1]
    expect((await ctx.shares.resolveLink(`${id}.${padded}`)).status).toBe("missing")

    expect((await ctx.shares.resolveLink(`${id}.${flipped}`)).status).toBe("missing")
    expect((await ctx.shares.resolveLink(id)).status).toBe("missing")
    expect((await ctx.shares.resolveLink("../../etc.passwd")).status).toBe("missing")
    // Signed with a different secret.
    const forged = `${id}.${await signValue(`share-link:${id}`, "some-other-secret-0123456789")}`
    expect((await ctx.shares.resolveLink(forged)).status).toBe("missing")
  })

  it("expires, can be extended with the same URL, and revoked", async () => {
    const file = await ctx.upload(ana, "photo.png")
    const { link } = await ctx.shares.createLink(ana, file.id, "1h")
    const token = tokenOf(link!.url)

    ctx.tick(HOUR + 1)
    expect(await ctx.shares.resolveLink(token)).toEqual({
      status: "expired",
      ownerName: "Ana Lima",
    })
    expect((await ctx.shares.getSharing(ana, file.id)).link!.expired).toBe(true)

    const extended = await ctx.shares.setLinkExpiry(ana, link!.id, "1d")
    expect(extended.link!.url).toBe(link!.url)
    expect((await ctx.shares.resolveLink(token)).status).toBe("ok")

    await ctx.shares.revokeLink(ana, link!.id)
    expect((await ctx.shares.resolveLink(token)).status).toBe("missing")
  })

  it("replaces the old link when a new one is created", async () => {
    const file = await ctx.upload(ana, "photo.png")
    const first = (await ctx.shares.createLink(ana, file.id, "7d")).link!
    const second = (await ctx.shares.createLink(ana, file.id, "30d")).link!
    expect(second.url).not.toBe(first.url)
    expect((await ctx.shares.resolveLink(tokenOf(first.url))).status).toBe("missing")
    expect([...ctx.store.shares.values()].filter((s) => s.kind === "link")).toHaveLength(1)
  })

  it("stops working while the file is in the trash", async () => {
    const file = await ctx.upload(ana, "photo.png")
    const { link } = await ctx.shares.createLink(ana, file.id, "7d")
    await ctx.drive.trashFile(ana, file.id)
    expect((await ctx.shares.resolveLink(tokenOf(link!.url))).status).toBe("missing")
    await expectCode(ctx.shares.createLink(ana, file.id, "7d"), "NOT_FOUND")
  })

  it("only the owner manages links", async () => {
    const file = await ctx.upload(ana, "photo.png")
    const { link } = await ctx.shares.createLink(ana, file.id, "7d")
    await expectCode(ctx.shares.createLink(ben, file.id, "7d"), "NOT_FOUND")
    await expectCode(ctx.shares.revokeLink(ben, link!.id), "NOT_FOUND")
    await expectCode(ctx.shares.setLinkExpiry(ben, link!.id, "30d"), "NOT_FOUND")
    // A link id isn't a person share.
    await expectCode(ctx.shares.removePerson(ana, link!.id), "NOT_FOUND")
  })
})

describe("demo seed sharing", () => {
  it("shares two teammate files with the demo user, and one each way", async () => {
    const ctx = setup(true)
    const mira: SessionUser = {
      id: DEMO_USER.accountId,
      name: DEMO_USER.fullName,
      email: DEMO_USER.email,
    }
    const jonas: SessionUser = {
      id: DEMO_TEAMMATE.accountId,
      name: DEMO_TEAMMATE.fullName,
      email: DEMO_TEAMMATE.email,
    }
    expect((await ctx.shares.sharedWithMe(mira)).map((f) => f.name)).toEqual([
      "Launch plan.pdf",
      "Standup notes.md",
    ])
    expect((await ctx.shares.sharedWithMe(jonas)).map((f) => f.name)).toEqual(["Q4 roadmap.pdf"])
    const byMira = await ctx.shares.sharedByMe(mira)
    expect(byMira.map((f) => f.name).sort()).toEqual(["Lisbon sunset.svg", "Q4 roadmap.pdf"])
    const sharing = await ctx.shares.getSharing(mira, "seed01")
    expect(sharing.people).toEqual([
      expect.objectContaining({ email: "jonas@example.com", name: "Jonas Reyes" }),
    ])
    // Teammate files don't count against the demo user's storage.
    expect((await ctx.files.list(mira, {})).some((f) => f.ownerId !== mira.id)).toBe(false)
  })
})
