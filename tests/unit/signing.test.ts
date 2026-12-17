import { describe, expect, it } from "vitest"

import { randomId, signToken, signValue, verifyToken, verifyValue } from "@/lib/signing"

const SECRET = "test-secret-that-is-long-enough-1234567890"

describe("signed tokens", () => {
  it("round-trips a payload", async () => {
    const token = await signToken({ sub: "u1", exp: Date.now() + 60_000 }, SECRET)
    expect(await verifyToken(token, SECRET)).toMatchObject({ sub: "u1" })
  })

  it("rejects a tampered payload", async () => {
    const token = await signToken({ sub: "u1", exp: Date.now() + 60_000 }, SECRET)
    const [, signature] = token.split(".")
    const forged = `${btoa(JSON.stringify({ sub: "admin", exp: Date.now() + 60_000 }))}.${signature}`
    expect(await verifyToken(forged, SECRET)).toBeNull()
  })

  it("rejects the wrong secret", async () => {
    const token = await signToken({ sub: "u1", exp: Date.now() + 60_000 }, SECRET)
    expect(await verifyToken(token, `${SECRET}-other`)).toBeNull()
  })

  it("rejects expired tokens", async () => {
    const now = 1_000_000
    const token = await signToken({ sub: "u1", exp: now + 10 }, SECRET)
    expect(await verifyToken(token, SECRET, now + 5)).not.toBeNull()
    expect(await verifyToken(token, SECRET, now + 10)).toBeNull()
  })

  it.each(["", "abc", "a.b.c", "!!!.???"])("rejects malformed token %j", async (token) => {
    expect(await verifyToken(token, SECRET)).toBeNull()
  })
})

describe("randomId", () => {
  it("is URL-safe and unique", () => {
    const ids = new Set(Array.from({ length: 200 }, () => randomId()))
    expect(ids.size).toBe(200)
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]+$/)
  })
})

describe("signValue / verifyValue", () => {
  it("signs deterministically and verifies in constant time", async () => {
    const a = await signValue("share-link:abc", "secret-one-0123456789")
    expect(a).toBe(await signValue("share-link:abc", "secret-one-0123456789"))
    expect(a).toMatch(/^[\w-]{43}$/)
    expect(await verifyValue("share-link:abc", a, "secret-one-0123456789")).toBe(true)
    expect(await verifyValue("share-link:abd", a, "secret-one-0123456789")).toBe(false)
    expect(await verifyValue("share-link:abc", a, "secret-two-0123456789")).toBe(false)
    expect(await verifyValue("share-link:abc", "not base64!", "secret-one-0123456789")).toBe(false)
  })
})

describe("canonical signatures", () => {
  it("rejects alternate spellings that differ only in padding bits", async () => {
    const secret = "secret-one-0123456789"
    const sig = await signValue("share-link:abc", secret)
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    // Canonical last characters have both padding bits clear; set one of them.
    const variant = sig.slice(0, -1) + alphabet[alphabet.indexOf(sig.at(-1)!) + 1]
    expect(await verifyValue("share-link:abc", sig, secret)).toBe(true)
    expect(await verifyValue("share-link:abc", variant, secret)).toBe(false)

    const token = await signToken({ sub: "u1", exp: Date.now() + 60_000 }, secret)
    const [body, tokenSig] = token.split(".") as [string, string]
    const tokenVariant = `${body}.${tokenSig.slice(0, -1)}${alphabet[alphabet.indexOf(tokenSig.at(-1)!) + 1]}`
    expect(await verifyToken(token, secret)).not.toBeNull()
    expect(await verifyToken(tokenVariant, secret)).toBeNull()
  })
})

describe("malformed signatures", () => {
  it("are rejected without throwing", async () => {
    for (const sig of ["token", "a", "not base64!", "", "abcde"]) {
      expect(await verifyValue("x", sig, "secret-one-0123456789")).toBe(false)
      expect(await verifyToken(`e30.${sig}`, "secret-one-0123456789")).toBeNull()
    }
  })
})
