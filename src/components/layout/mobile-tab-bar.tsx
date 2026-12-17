"use client"

import { motion } from "framer-motion"
import { FolderClosed, LayoutGrid, Search, Users } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { useCommandMenu } from "@/components/command-menu"
import { cn } from "@/lib/utils"

import { isActive } from "./nav-config"

const TABS = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/files", label: "Files", icon: FolderClosed },
  { href: "/shared", label: "Shared", icon: Users },
] as const

const itemClass =
  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition-colors"

/** Bottom tab bar for phones and tablets; hidden when the sidebar is visible. */
export function MobileTabBar() {
  const pathname = usePathname()
  const { setOpen } = useCommandMenu()

  return (
    <nav
      aria-label="Quick"
      className="fixed inset-x-2 bottom-2 z-30 flex gap-1 rounded-2xl glass-strong p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      {TABS.map((tab) => {
        const active =
          isActive(pathname, tab.href) || (tab.href === "/files" && pathname.startsWith("/files"))
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              itemClass,
              active ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              // Slides between tabs like the sidebar's marker.
              <motion.span
                layoutId="tab-active"
                className="absolute inset-0 rounded-xl bg-primary/12"
                transition={{ type: "spring", stiffness: 500, damping: 40 }}
              />
            )}
            <tab.icon className="relative size-5" aria-hidden />
            <span className="relative">{tab.label}</span>
          </Link>
        )
      })}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(itemClass, "text-muted-foreground hover:text-foreground")}
      >
        <Search className="size-5" aria-hidden />
        Search
      </button>
    </nav>
  )
}
