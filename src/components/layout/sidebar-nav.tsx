"use client"

import { motion } from "framer-motion"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

import { CATEGORY_NAV, PRIMARY_NAV, SECONDARY_NAV, isActive, type NavItem } from "./nav-config"

function NavLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const pathname = usePathname()
  const active = isActive(pathname, item.href)
  const Icon = item.icon

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
        active
          ? "text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active"
          className="absolute inset-0 rounded-lg bg-sidebar-accent"
          transition={{ type: "spring", stiffness: 500, damping: 40 }}
        />
      )}
      <Icon
        className="relative size-4 shrink-0"
        style={item.color ? { color: item.color } : undefined}
        aria-hidden
      />
      <span className="relative">{item.label}</span>
    </Link>
  )
}

function NavGroup({
  label,
  items,
  onNavigate,
}: {
  label?: string
  items: NavItem[]
  onNavigate?: () => void
}) {
  return (
    <div className="flex flex-col gap-1">
      {label && <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">{label}</p>}
      {items.map((item) => (
        <NavLink key={item.href} item={item} onNavigate={onNavigate} />
      ))}
    </div>
  )
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-4">
      <NavGroup items={PRIMARY_NAV} onNavigate={onNavigate} />
      <NavGroup label="By type" items={CATEGORY_NAV} onNavigate={onNavigate} />
      <NavGroup items={SECONDARY_NAV} onNavigate={onNavigate} />
    </nav>
  )
}
