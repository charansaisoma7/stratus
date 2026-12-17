"use client"

import Link from "next/link"
import { useState } from "react"

import { Logo } from "@/components/brand/logo"
import { CommandMenuProvider } from "@/components/command-menu"
import { UploadProvider } from "@/components/files/upload-provider"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import type { SessionUser } from "@/types/domain"

import { AppHeader } from "./app-header"
import { MobileTabBar } from "./mobile-tab-bar"
import { SidebarNav } from "./sidebar-nav"
import { StorageMeter } from "./storage-meter"
import { StrataBackground } from "./strata-background"

type AppShellProps = {
  user: SessionUser
  demoMode?: boolean
  storage: { used: number; total: number }
  maxUploadBytes: number
  children: React.ReactNode
}

function SidebarBody({
  storage,
  onNavigate,
}: Pick<AppShellProps, "storage"> & { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 p-4">
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex h-10 items-center rounded-lg px-2"
        aria-label="Stratus home"
      >
        <Logo />
      </Link>
      <div className="-mx-1 flex-1 overflow-y-auto px-1">
        <SidebarNav onNavigate={onNavigate} />
      </div>
      <StorageMeter used={storage.used} total={storage.total} />
    </div>
  )
}

export function AppShell({
  user,
  demoMode = false,
  storage,
  maxUploadBytes,
  children,
}: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <CommandMenuProvider>
      <UploadProvider ownerId={user.id} maxUploadBytes={maxUploadBytes}>
        <a
          href="#main"
          className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
        >
          Skip to content
        </a>
        <StrataBackground />

        <div className="flex min-h-dvh">
          <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-sidebar-border bg-sidebar backdrop-blur-xl lg:block">
            <SidebarBody storage={storage} />
          </aside>

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetContent side="left" className="w-72 bg-popover p-0">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <SheetDescription className="sr-only">Pages and file types</SheetDescription>
              <SidebarBody storage={storage} onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>

          <div className="flex min-w-0 flex-1 flex-col">
            <AppHeader user={user} demoMode={demoMode} onOpenMenu={() => setMenuOpen(true)} />
            <main
              id="main"
              tabIndex={-1}
              className="flex-1 px-4 pt-4 pb-28 outline-none sm:px-6 lg:px-8 lg:pb-12"
            >
              <div className="mx-auto w-full max-w-7xl">{children}</div>
            </main>
          </div>
        </div>

        <MobileTabBar />
      </UploadProvider>
    </CommandMenuProvider>
  )
}
