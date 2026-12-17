import "server-only"

import { headers } from "next/headers"

import { DomainError } from "@/lib/result"

/**
 * Fixed-window, in-memory rate limiter. Per server instance: good for a single
 * node and for demo deployments. For multi-instance production, back
 * `RateLimitStore` with Redis (e.g. Upstash) without touching callers.
 */
export type RateLimitRule = { limit: number; windowMs: number }

export interface RateLimitStore {
  hit(key: string, windowMs: number, now: number): { count: number; resetAt: number }
}

export class MemoryRateLimitStore implements RateLimitStore {
  private buckets = new Map<string, { count: number; resetAt: number }>()

  hit(key: string, windowMs: number, now: number) {
    const bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs }
      this.buckets.set(key, fresh)
      if (this.buckets.size > 10_000) this.sweep(now)
      return fresh
    }
    bucket.count += 1
    return bucket
  }

  private sweep(now: number) {
    for (const [key, bucket] of this.buckets) if (bucket.resetAt <= now) this.buckets.delete(key)
  }
}

const globalStore = globalThis as unknown as { __stratusRateLimit?: MemoryRateLimitStore }
const store = (globalStore.__stratusRateLimit ??= new MemoryRateLimitStore())

export function checkRateLimit(
  key: string,
  rule: RateLimitRule,
  now = Date.now(),
  limiterStore: RateLimitStore = store,
) {
  const { count, resetAt } = limiterStore.hit(key, rule.windowMs, now)
  return {
    ok: count <= rule.limit,
    remaining: Math.max(0, rule.limit - count),
    retryAfterMs: resetAt - now,
  }
}

/** Throws RATE_LIMITED when the key is over its limit. */
export function enforceRateLimit(key: string, rule: RateLimitRule) {
  const result = checkRateLimit(key, rule)
  if (!result.ok) {
    const seconds = Math.ceil(result.retryAfterMs / 1000)
    throw new DomainError(
      "RATE_LIMITED",
      `Too many attempts. Try again in ${seconds < 60 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`}.`,
      { retryAfterMs: result.retryAfterMs },
    )
  }
}

export async function clientIp(): Promise<string> {
  const h = await headers()
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown"
}

export const RATE_LIMITS = {
  requestCodePerEmail: { limit: 5, windowMs: 10 * 60_000 },
  requestCodePerIp: { limit: 20, windowMs: 10 * 60_000 },
  verifyCodePerToken: { limit: 5, windowMs: 15 * 60_000 },
  verifyCodePerIp: { limit: 30, windowMs: 10 * 60_000 },
  uploadsPerUser: { limit: 120, windowMs: 10 * 60_000 },
  fileMutationsPerUser: { limit: 120, windowMs: 60_000 },
  searchPerUser: { limit: 120, windowMs: 60_000 },
  sharesPerUser: { limit: 60, windowMs: 60_000 },
  /** Public links: page views and byte requests (video seeks make several). */
  publicLinkPerIp: { limit: 300, windowMs: 60_000 },
} satisfies Record<string, RateLimitRule>
