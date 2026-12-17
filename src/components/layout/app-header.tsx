"use client"

import { Menu, Search } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

import { LogoMark } from "@/components/brand/logo"
import { useCommandMenu } from "@/components/command-menu"
import { UploadButton } from "@/components/files/upload-button"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { SessionUser } from "@/types/domain"

import { UserMenu } from "./user-menu"

function useIsMac() {
  const [isMac, setIsMac] = useState(false)
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.userAgent))
  }, [])
  return isMac
}

export function AppHeader({
  user,
  demoMode,
  onOpenMenu,
}: {
  user: SessionUser
  demoMode: boolean
  onOpenMenu: () => void
}) {
  const { setOpen } = useCommandMenu()
  const isMac = useIsMac()

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 px-4 sm:px-6 lg:px-8">
      <div className="absolute inset-x-0 top-0 h-full border-x-0 border-t-0 glass-strong lg:hidden" />

      <Button
        variant="ghost"
        size="icon-lg"
        className="relative lg:hidden"
        onClick={onOpenMenu}
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </Button>
      <Link href="/dashboard" className="relative lg:hidden" aria-label="Stratus home">
        <LogoMark className="size-7" />
      </Link>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative ml-auto flex h-10 w-10 items-center justify-center gap-2 rounded-xl glass text-sm text-muted-foreground transition-colors hover:text-foreground sm:w-full sm:max-w-md sm:justify-start sm:px-4 lg:ml-0"
        aria-label="Search files and pages"
        aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="hidden sm:inline">Search files and pages</span>
        <kbd className="ml-auto hidden rounded-md border bg-muted px-2 py-0.5 font-sans text-[11px] font-medium sm:inline">
          {isMac ? "⌘" : "Ctrl"} K
        </kbd>
      </button>

      <div className="relative flex items-center gap-1 lg:ml-auto">
        {demoMode && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge
                variant="outline"
                tabIndex={0}
                className="mr-1 hidden border-[var(--ft-media)]/40 text-[var(--ft-media)] sm:inline-flex"
              >
                Demo mode
              </Badge>
            </TooltipTrigger>
            <TooltipContent className="max-w-60">
              Sample data on this server. Changes reset when it restarts.
            </TooltipContent>
          </Tooltip>
        )}
        <UploadButton compact className="mr-1" />
        <ThemeToggle />
        <UserMenu user={user} />
      </div>
    </header>
  )
}
