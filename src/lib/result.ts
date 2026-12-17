/**
 * Typed results for Server Actions. Actions never throw across the network
 * boundary for expected failures; they return `{ ok: false, error }` and the
 * UI turns that into inline messages or toasts.
 */

export type ErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INVALID_CODE"
  | "RATE_LIMITED"
  | "QUOTA_EXCEEDED"
  | "UNAVAILABLE"
  | "INTERNAL"

export type AppError = {
  code: ErrorCode
  message: string
  fieldErrors?: Record<string, string[] | undefined>
  retryAfterMs?: number
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }

export const ok = <T>(data: T): Result<T> => ({ ok: true, data })

export const fail = (
  code: ErrorCode,
  message: string,
  extra?: Omit<AppError, "code" | "message">,
): Result<never> => ({ ok: false, error: { code, message, ...extra } })

/** Domain error thrown inside services and adapters, mapped to a Result at the action edge. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly extra?: Omit<AppError, "code" | "message">,
  ) {
    super(message)
    this.name = "DomainError"
  }
}

export function toResultError(error: unknown): Result<never> {
  if (error instanceof DomainError) return fail(error.code, error.message, error.extra)
  console.error("[stratus] unexpected error", error)
  return fail("INTERNAL", "Something went wrong on our side. Try again in a moment.")
}
