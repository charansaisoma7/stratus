import type { Metadata } from "next"

import { AuthForm } from "@/components/auth/auth-form"
import { isDemoMode } from "@/server/session"

export const metadata: Metadata = { title: "Sign in" }

type Props = { searchParams: Promise<{ next?: string; reason?: string }> }

export default async function SignInPage({ searchParams }: Props) {
  const { next, reason } = await searchParams
  return (
    <AuthForm
      mode="sign-in"
      demoMode={isDemoMode()}
      next={next}
      notice={reason === "session" ? "Your session ended. Sign in again to continue." : undefined}
    />
  )
}
