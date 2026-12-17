import "server-only"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { fail, ok, toResultError, type Result } from "@/lib/result"
import { RATE_LIMITS, enforceRateLimit } from "@/server/rate-limit"
import { requireUser } from "@/server/session"
import type { SessionUser } from "@/types/domain"

/** Turn a Zod error into a VALIDATION result with per-field messages. */
export function validationFailure(error: z.ZodError) {
  const fieldErrors = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>
  const first = Object.values(fieldErrors).flat()[0] ?? "Check the highlighted fields."
  return fail("VALIDATION", first, { fieldErrors })
}

/** Pages that show file lists or storage totals. */
export function revalidateFiles() {
  revalidatePath("/", "layout")
}

/**
 * The shape of every file/folder mutation: validate input, require a session,
 * rate limit, run, revalidate, and turn failures into a typed Result.
 */
export async function mutate<TInput, TOutput>(
  schema: z.ZodType<TInput>,
  input: unknown,
  run: (user: SessionUser, data: TInput) => Promise<TOutput>,
): Promise<Result<TOutput>> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  try {
    const user = await requireUser()
    enforceRateLimit(`files:${user.id}`, RATE_LIMITS.fileMutationsPerUser)
    const data = await run(user, parsed.data)
    revalidateFiles()
    return ok(data)
  } catch (error) {
    return toResultError(error)
  }
}
