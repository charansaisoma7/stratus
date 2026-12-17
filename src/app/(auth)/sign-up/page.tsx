import type { Metadata } from "next"

import { AuthForm } from "@/components/auth/auth-form"
import { isDemoMode } from "@/server/session"

export const metadata: Metadata = { title: "Create account" }

type Props = { searchParams: Promise<{ next?: string }> }

export default async function SignUpPage({ searchParams }: Props) {
  const { next } = await searchParams
  return <AuthForm mode="sign-up" demoMode={isDemoMode()} next={next} />
}
