import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  color = "var(--primary)",
  className,
}: {
  icon: LucideIcon
  title: string
  description: string
  action?: React.ReactNode
  color?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl glass px-6 py-16 text-center",
        className,
      )}
    >
      <div className="relative mb-6">
        {/* Stacked strata behind the icon echo the brand mark */}
        <span
          aria-hidden
          className="absolute -inset-x-4 top-2 h-3 rounded-full opacity-30 blur-sm"
          style={{ background: color }}
        />
        <span
          className="relative flex size-16 items-center justify-center rounded-2xl"
          style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}
        >
          <Icon className="size-8" aria-hidden />
        </span>
      </div>
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}
