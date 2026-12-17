import "server-only"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { cache } from "react"

import type { SessionUser } from "@/types/domain"

import { getBackend } from "./adapters"
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, isDemoMode } from "./config"
import { createAuthService } from "./services/auth-service"

export function authService() {
  return createAuthService(getBackend())
}

export async function readSessionSecret() {
  return (await cookies()).get(SESSION_COOKIE)?.value
}

export async function setSessionCookie(secret: string) {
  ;(await cookies()).set(SESSION_COOKIE, secret, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  })
}

export async function clearSessionCookie() {
  ;(await cookies()).delete(SESSION_COOKIE)
}

/** The signed-in user for this request, or null. Deduplicated per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  // Read the cookie first: it marks the route dynamic, so `next build` never
  // reaches the backend (or needs its secrets), and signed-out requests skip it.
  const secret = await readSessionSecret()
  if (!secret) return null
  return authService().getUser(secret)
})

/** For protected server components and actions. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser()
  if (!user) redirect("/sign-in?reason=session")
  return user
}

export { isDemoMode }
