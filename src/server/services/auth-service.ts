import { DomainError } from "@/lib/result"
import type { SessionUser } from "@/types/domain"

import type { DemoBackend } from "../adapters/demo"
import { DEMO_USER } from "../adapters/demo/store"
import type { Account, Backend, EmailCodeChallenge, UserProfile } from "../adapters/types"

/** "mira.okafor@x.com" -> "Mira Okafor" */
export function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? ""
  const words = local
    .split(/[._+-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase())
  return words.join(" ") || "Stratus user"
}

function toSessionUser(profile: UserProfile): SessionUser {
  return {
    id: profile.accountId,
    name: profile.fullName,
    email: profile.email,
    avatarUrl: profile.avatarUrl,
  }
}

function accountToSessionUser(account: Account): SessionUser {
  return {
    id: account.accountId,
    name: account.name ?? nameFromEmail(account.email),
    email: account.email,
  }
}

export type RequestCodeArgs =
  { mode: "sign-in"; email: string } | { mode: "sign-up"; email: string; fullName: string }

export function createAuthService(backend: Backend) {
  return {
    async requestCode(args: RequestCodeArgs): Promise<EmailCodeChallenge> {
      const existing = await backend.users.findByEmail(args.email)
      if (args.mode === "sign-in" && !existing) {
        throw new DomainError("NOT_FOUND", "No account uses this email. Create one instead.", {
          fieldErrors: { email: ["No account uses this email. Create one instead."] },
        })
      }
      if (args.mode === "sign-up" && existing) {
        throw new DomainError(
          "CONFLICT",
          "An account with this email already exists. Sign in instead.",
          {
            fieldErrors: { email: ["An account with this email already exists. Sign in instead."] },
          },
        )
      }
      return backend.auth.sendEmailCode(args.email)
    },

    async verifyCode(args: { tokenId: string; code: string; fullName?: string }) {
      const { sessionSecret, account } = await backend.auth.verifyEmailCode(args.tokenId, args.code)
      // The profile is created only after the email is proven, so abandoned
      // sign-ups never block an address.
      const profile =
        (await backend.users.findByAccountId(account.accountId)) ??
        (await backend.users.create({
          accountId: account.accountId,
          email: account.email,
          fullName: args.fullName ?? account.name ?? nameFromEmail(account.email),
        }))
      return { sessionSecret, user: toSessionUser(profile) }
    },

    async getUser(sessionSecret: string | undefined): Promise<SessionUser | null> {
      if (!sessionSecret) return null
      const account = await backend.auth.getAccount(sessionSecret)
      if (!account) return null
      const profile = await backend.users.findByAccountId(account.accountId)
      // Demo data is per instance; fall back to the identity in the session.
      return profile ? toSessionUser(profile) : accountToSessionUser(account)
    },

    endSession(sessionSecret: string) {
      return backend.auth.endSession(sessionSecret)
    },

    async startDemoSession() {
      if (backend.kind !== "demo") {
        throw new DomainError("FORBIDDEN", "The demo account is only available in demo mode.")
      }
      const sessionSecret = await (backend as DemoBackend).auth.mintSession({
        accountId: DEMO_USER.accountId,
        email: DEMO_USER.email,
        name: DEMO_USER.fullName,
      })
      return { sessionSecret }
    },
  }
}

export type AuthService = ReturnType<typeof createAuthService>
