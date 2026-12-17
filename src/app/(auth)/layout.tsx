import Link from "next/link"
import { redirect } from "next/navigation"

import { BrandPanel } from "@/components/auth/brand-panel"
import { Logo } from "@/components/brand/logo"
import { StrataBackground } from "@/components/layout/strata-background"
import { ThemeToggle } from "@/components/theme-toggle"
import { getCurrentUser } from "@/server/session"

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/dashboard")

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <StrataBackground />
      <aside className="sticky top-0 hidden h-dvh border-r border-sidebar-border lg:block">
        <BrandPanel />
      </aside>

      <div className="flex min-h-dvh flex-col">
        <header className="flex h-16 items-center justify-between px-4 sm:px-6">
          <Link href="/sign-in" className="lg:invisible" aria-label="Stratus home">
            <Logo />
          </Link>
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-start justify-center px-4 pt-6 pb-12 sm:items-center sm:px-6">
          <div className="w-full max-w-[26rem]">{children}</div>
        </main>
      </div>
    </div>
  )
}
