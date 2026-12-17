import { z } from "zod"

export const emailSchema = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address.")
  .max(254, "That email address is too long.")
  .pipe(z.email("Enter a valid email address, like name@example.com."))

export const fullNameSchema = z
  .string({ error: "Enter your name." })
  .trim()
  // Collapse runs of whitespace and drop control characters
  .transform((v) => v.replace(/[\p{C}]/gu, "").replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(2, "Enter at least 2 characters.")
      .max(60, "Keep your name under 60 characters."),
  )

export const otpSchema = z
  .string({ error: "Enter the 6-digit code." })
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code from your email.")

/** Appwrite token ids: up to 36 chars of a-z, A-Z, 0-9, period, hyphen, underscore. */
export const tokenIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/, "This sign-in attempt expired. Start again.")

export const signInSchema = z.object({ email: emailSchema })
export const signUpSchema = z.object({ fullName: fullNameSchema, email: emailSchema })

export const requestCodeSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("sign-in"), email: emailSchema }),
  z.object({ mode: z.literal("sign-up"), email: emailSchema, fullName: fullNameSchema }),
])

export const verifyCodeSchema = z.object({
  tokenId: tokenIdSchema,
  code: otpSchema,
  email: emailSchema,
  fullName: fullNameSchema.optional(),
  next: z.string().max(512).optional(),
})

export type SignInInput = z.infer<typeof signInSchema>
export type SignUpInput = z.infer<typeof signUpSchema>
export type RequestCodeInput = z.input<typeof requestCodeSchema>
export type VerifyCodeInput = z.input<typeof verifyCodeSchema>

/**
 * Only allow same-origin relative redirects ("/files", not "//evil.com" or
 * "https://evil.com"). Anything else falls back to the dashboard.
 */
export function safeRedirectPath(next: string | null | undefined, fallback = "/dashboard") {
  if (!next || typeof next !== "string") return fallback
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback
  try {
    const url = new URL(next, "http://stratus.invalid")
    if (url.origin !== "http://stratus.invalid") return fallback
    if (url.pathname.startsWith("/sign-in") || url.pathname.startsWith("/sign-up")) return fallback
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return fallback
  }
}
