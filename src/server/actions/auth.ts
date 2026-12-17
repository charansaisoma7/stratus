"use server"

import { redirect } from "next/navigation"
import { DomainError, fail, ok, toResultError, type Result } from "@/lib/result"
import {
  requestCodeSchema,
  safeRedirectPath,
  verifyCodeSchema,
  type RequestCodeInput,
  type VerifyCodeInput,
} from "@/lib/validation/auth"
import { RATE_LIMITS, clientIp, enforceRateLimit } from "@/server/rate-limit"
import {
  authService,
  clearSessionCookie,
  isDemoMode,
  readSessionSecret,
  setSessionCookie,
} from "@/server/session"

import { validationFailure } from "./shared"

export async function requestCodeAction(
  input: RequestCodeInput,
): Promise<Result<{ tokenId: string; demoCode?: string }>> {
  const parsed = requestCodeSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  try {
    const ip = await clientIp()
    enforceRateLimit(`code:ip:${ip}`, RATE_LIMITS.requestCodePerIp)
    enforceRateLimit(`code:email:${parsed.data.email}`, RATE_LIMITS.requestCodePerEmail)

    const challenge = await authService().requestCode(parsed.data)
    return ok(challenge)
  } catch (error) {
    return toResultError(error)
  }
}

export async function verifyCodeAction(
  input: VerifyCodeInput,
): Promise<Result<{ redirectTo: string }>> {
  const parsed = verifyCodeSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)

  try {
    const ip = await clientIp()
    enforceRateLimit(`verify:ip:${ip}`, RATE_LIMITS.verifyCodePerIp)
    enforceRateLimit(`verify:token:${parsed.data.tokenId}`, RATE_LIMITS.verifyCodePerToken)

    const { sessionSecret, user } = await authService().verifyCode(parsed.data)
    if (user.email !== parsed.data.email) {
      throw new DomainError("INVALID_CODE", "This code belongs to a different email. Start again.")
    }
    await setSessionCookie(sessionSecret)
    return ok({ redirectTo: safeRedirectPath(parsed.data.next) })
  } catch (error) {
    return toResultError(error)
  }
}

export async function signOutAction() {
  const secret = await readSessionSecret()
  if (secret) await authService().endSession(secret)
  await clearSessionCookie()
  redirect("/sign-in")
}

export async function startDemoAction(): Promise<Result<never> | void> {
  if (!isDemoMode()) return fail("FORBIDDEN", "Demo mode is turned off on this server.")
  try {
    const ip = await clientIp()
    enforceRateLimit(`demo:ip:${ip}`, RATE_LIMITS.requestCodePerIp)
    const { sessionSecret } = await authService().startDemoSession()
    await setSessionCookie(sessionSecret)
  } catch (error) {
    return toResultError(error)
  }
  redirect("/dashboard")
}
