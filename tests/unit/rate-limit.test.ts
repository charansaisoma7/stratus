import { describe, expect, it } from "vitest"

import { MemoryRateLimitStore, checkRateLimit } from "@/server/rate-limit"

describe("checkRateLimit", () => {
  const rule = { limit: 3, windowMs: 1000 }

  it("allows up to the limit, then blocks until the window resets", () => {
    const store = new MemoryRateLimitStore()
    const t0 = 10_000
    expect(checkRateLimit("k", rule, t0, store).ok).toBe(true)
    expect(checkRateLimit("k", rule, t0 + 1, store).ok).toBe(true)
    expect(checkRateLimit("k", rule, t0 + 2, store)).toMatchObject({ ok: true, remaining: 0 })

    const blocked = checkRateLimit("k", rule, t0 + 500, store)
    expect(blocked.ok).toBe(false)
    expect(blocked.retryAfterMs).toBe(500)

    expect(checkRateLimit("k", rule, t0 + 1000, store).ok).toBe(true)
  })

  it("tracks keys independently", () => {
    const store = new MemoryRateLimitStore()
    for (let i = 0; i < 3; i++) checkRateLimit("a", rule, 0, store)
    expect(checkRateLimit("a", rule, 1, store).ok).toBe(false)
    expect(checkRateLimit("b", rule, 1, store).ok).toBe(true)
  })
})
