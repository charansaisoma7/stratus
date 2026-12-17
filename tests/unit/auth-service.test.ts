import { beforeEach, describe, expect, it } from "vitest"

import { DomainError } from "@/lib/result"
import { createDemoBackend } from "@/server/adapters/demo"
import { DEMO_USER, createDemoStore, type DemoStore } from "@/server/adapters/demo/store"
import { createAuthService, nameFromEmail } from "@/server/services/auth-service"

const SECRET = "unit-test-signing-secret-0123456789abcdef"

function setup(now = () => Date.now()) {
  const store: DemoStore = createDemoStore()
  const backend = createDemoBackend(SECRET, store, now)
  return { store, backend, auth: createAuthService(backend) }
}

async function expectDomainError(promise: Promise<unknown>, code: DomainError["code"]) {
  await expect(promise).rejects.toBeInstanceOf(DomainError)
  await promise.catch((e: DomainError) => expect(e.code).toBe(code))
}

describe("auth service (demo backend)", () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => {
    ctx = setup()
  })

  it("signs up a new user only after the code is verified", async () => {
    const challenge = await ctx.auth.requestCode({
      mode: "sign-up",
      email: "ana@example.com",
      fullName: "Ana Lima",
    })
    expect(challenge.demoCode).toMatch(/^\d{6}$/)
    expect(await ctx.backend.users.findByEmail("ana@example.com")).toBeNull()

    const { sessionSecret, user } = await ctx.auth.verifyCode({
      tokenId: challenge.tokenId,
      code: challenge.demoCode!,
      fullName: "Ana Lima",
    })
    expect(user).toMatchObject({ name: "Ana Lima", email: "ana@example.com" })
    expect(await ctx.auth.getUser(sessionSecret)).toMatchObject({ email: "ana@example.com" })
  })

  it("rejects sign-up for an existing email", async () => {
    await expectDomainError(
      ctx.auth.requestCode({ mode: "sign-up", email: DEMO_USER.email, fullName: "Someone" }),
      "CONFLICT",
    )
  })

  it("rejects sign-in for an unknown email", async () => {
    await expectDomainError(
      ctx.auth.requestCode({ mode: "sign-in", email: "nobody@example.com" }),
      "NOT_FOUND",
    )
  })

  it("signs in an existing user with the same account id", async () => {
    const challenge = await ctx.auth.requestCode({ mode: "sign-in", email: DEMO_USER.email })
    const { user } = await ctx.auth.verifyCode({
      tokenId: challenge.tokenId,
      code: challenge.demoCode!,
    })
    expect(user.id).toBe(DEMO_USER.accountId)
  })

  it("rejects a wrong code, then locks the token after too many attempts", async () => {
    const challenge = await ctx.auth.requestCode({ mode: "sign-in", email: DEMO_USER.email })
    const wrong = challenge.demoCode === "000000" ? "111111" : "000000"
    for (let i = 0; i < 5; i++) {
      await expectDomainError(
        ctx.auth.verifyCode({ tokenId: challenge.tokenId, code: wrong }),
        "INVALID_CODE",
      )
    }
    // Even the right code fails once the attempt budget is spent.
    await expectDomainError(
      ctx.auth.verifyCode({ tokenId: challenge.tokenId, code: challenge.demoCode! }),
      "INVALID_CODE",
    )
  })

  it("expires codes after 15 minutes", async () => {
    let t = 1_700_000_000_000
    const timed = setup(() => t)
    const challenge = await timed.auth.requestCode({ mode: "sign-in", email: DEMO_USER.email })
    t += 15 * 60_000
    await expectDomainError(
      timed.auth.verifyCode({ tokenId: challenge.tokenId, code: challenge.demoCode! }),
      "INVALID_CODE",
    )
  })

  it("makes a code single-use", async () => {
    const challenge = await ctx.auth.requestCode({ mode: "sign-in", email: DEMO_USER.email })
    await ctx.auth.verifyCode({ tokenId: challenge.tokenId, code: challenge.demoCode! })
    await expectDomainError(
      ctx.auth.verifyCode({ tokenId: challenge.tokenId, code: challenge.demoCode! }),
      "INVALID_CODE",
    )
  })

  it("ends sessions", async () => {
    const { sessionSecret } = await ctx.auth.startDemoSession()
    expect(await ctx.auth.getUser(sessionSecret)).toMatchObject({ email: DEMO_USER.email })
    await ctx.auth.endSession(sessionSecret)
    expect(await ctx.auth.getUser(sessionSecret)).toBeNull()
  })

  it("returns null for missing or forged sessions", async () => {
    expect(await ctx.auth.getUser(undefined)).toBeNull()
    expect(await ctx.auth.getUser("forged.token")).toBeNull()
  })

  it("falls back to the session identity when this instance lacks the profile", async () => {
    const { sessionSecret } = await ctx.auth.startDemoSession()
    ctx.store.users.clear()
    expect(await ctx.auth.getUser(sessionSecret)).toMatchObject({
      id: DEMO_USER.accountId,
      name: DEMO_USER.fullName,
    })
  })
})

describe("nameFromEmail", () => {
  it.each([
    ["mira.okafor@example.com", "Mira Okafor"],
    ["j_doe+files@x.io", "J Doe Files"],
    ["@x.io", "Stratus user"],
  ])("%s -> %s", (email, name) => {
    expect(nameFromEmail(email)).toBe(name)
  })
})
