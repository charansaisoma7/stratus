import { z } from "zod"

import type { LinkExpiry } from "@/types/domain"

import { emailSchema } from "./auth"
import { idSchema } from "./files"

/** Public links always expire. Durations in ms, labels for the picker. */
export const LINK_EXPIRIES = {
  "1h": { ms: 60 * 60_000, label: "1 hour" },
  "1d": { ms: 24 * 60 * 60_000, label: "1 day" },
  "7d": { ms: 7 * 24 * 60 * 60_000, label: "7 days" },
  "30d": { ms: 30 * 24 * 60 * 60_000, label: "30 days" },
} as const satisfies Record<LinkExpiry, { ms: number; label: string }>

export const DEFAULT_LINK_EXPIRY: LinkExpiry = "7d"

const linkExpirySchema = z.enum(Object.keys(LINK_EXPIRIES) as [LinkExpiry, ...LinkExpiry[]], {
  error: "Choose how long the link should work.",
})

export const sharingQuerySchema = z.object({ fileId: idSchema })

export const sharePersonSchema = z.object({
  fileId: idSchema,
  email: emailSchema.pipe(z.string()),
})

export const shareIdSchema = z.object({ id: idSchema })

export const createLinkSchema = z.object({ fileId: idSchema, expiry: linkExpirySchema })

export const linkExpirySchemaInput = z.object({ id: idSchema, expiry: linkExpirySchema })

/** `<shareId>.<base64url HMAC>`; the signature is checked separately. */
export const linkTokenSchema = z
  .string()
  .max(120)
  .regex(/^[A-Za-z0-9_-]{1,36}\.[A-Za-z0-9_-]{43}$/)
