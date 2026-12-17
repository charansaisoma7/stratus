import { useId } from "react"

import { cn } from "@/lib/utils"

/** Three offset strata bars: the Stratus mark. */
export function LogoMark({ className }: { className?: string }) {
  // Unique gradient ids: duplicate ids break when one copy sits in a hidden subtree
  const uid = `stratus-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  const a = `${uid}-a`
  const b = `${uid}-b`
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <defs>
        <linearGradient id={a} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#8EC5FF" />
          <stop offset="1" stopColor="#B9A6FF" />
        </linearGradient>
        <linearGradient id={b} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#6E9CF0" />
          <stop offset="1" stopColor="#8EC5FF" />
        </linearGradient>
      </defs>
      <rect x="9" y="6" width="19" height="5" rx="2.5" fill={`url(#${a})`} />
      <rect x="4" y="13.5" width="22" height="5" rx="2.5" fill={`url(#${b})`} opacity="0.9" />
      <rect x="7" y="21" width="17" height="5" rx="2.5" fill="#F5B98A" opacity="0.85" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="font-display text-xl font-semibold tracking-tight">Stratus</span>
    </span>
  )
}
