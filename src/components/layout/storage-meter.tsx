import { formatBytes } from "@/lib/file-types"
import { percentOf, usedRatio } from "@/lib/storage-display"

/** Compact quota bar for the sidebar. The dashboard has the full radial chart. */
export function StorageMeter({ used, total }: { used: number; total: number }) {
  const pct = usedRatio(used, total) * 100

  return (
    <div className="rounded-xl glass p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">Storage</span>
        <span className="text-xs text-muted-foreground tabular-nums">{percentOf(used, total)}</span>
      </div>
      <div
        role="meter"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={used}
        aria-valuetext={`${formatBytes(used)} of ${formatBytes(total)} used`}
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-primary to-[var(--ft-document)] transition-[width] duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground tabular-nums">
        {formatBytes(used)} of {formatBytes(total)}
      </p>
    </div>
  )
}
