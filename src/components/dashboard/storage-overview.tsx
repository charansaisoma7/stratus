"use client"

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion"
import { AlertTriangle } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { CATEGORY_META, CHART_ORDER, chartColor, formatBytes } from "@/lib/file-types"
import { percentOf, storageLevel, usedRatio, type StorageLevel } from "@/lib/storage-display"
import { cn } from "@/lib/utils"
import type { StorageUsage } from "@/types/domain"

const SIZE = 184
const STROKE = 14
const RADIUS = (SIZE - STROKE) / 2
const EASE = [0.22, 1, 0.36, 1] as const
const DURATION = 1.1

type Part = {
  key: string
  label: string
  bytes: number
  count: number
  color: string
  href: string
}

/** Meter color carries state; the label and icon say it in words too. */
const LEVELS: Record<StorageLevel, { color: string; label: string | null }> = {
  ok: { color: "var(--primary)", label: null },
  low: { color: "var(--warning)", label: "Running low" },
  "almost-full": { color: "var(--destructive)", label: "Almost full" },
  full: { color: "var(--destructive)", label: "Full" },
}

/** The hero figure counts up with the ring, unless motion is reduced. */
function CountUp({ to, label, reduce }: { to: number; label: string; reduce: boolean }) {
  const value = useMotionValue(reduce ? to : 0)
  const text = useTransform(value, (v) => `${Math.round(v)}%`)
  // Under 1% there's nothing to count; "<1%" is shown as is.
  const counts = !reduce && to >= 1

  useEffect(() => {
    if (!counts) return
    const controls = animate(value, to, { duration: DURATION, ease: EASE })
    return () => controls.stop()
  }, [counts, to, value])

  return counts ? <motion.span>{text}</motion.span> : <span>{label}</span>
}

function RadialMeter({ usage, reduce }: { usage: StorageUsage; reduce: boolean }) {
  const ratio = usedRatio(usage.used, usage.total)
  const { color, label } = LEVELS[storageLevel(usage.used, usage.total)]
  const percent = percentOf(usage.used, usage.total)

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        role="meter"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={usage.total}
        aria-valuenow={usage.used}
        aria-valuetext={`${formatBytes(usage.used)} of ${formatBytes(usage.total)} used (${percent})`}
        className="relative"
        style={{ width: SIZE, height: SIZE }}
      >
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="-rotate-90"
          aria-hidden
        >
          {/* Track: a lighter step of the fill's own color. */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            style={{ stroke: `color-mix(in oklab, ${color} 16%, transparent)` }}
          />
          {usage.used > 0 && (
            <motion.circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeLinecap="round"
              style={{ stroke: color }}
              initial={{ pathLength: reduce ? ratio : 0 }}
              animate={{ pathLength: ratio }}
              transition={{ duration: reduce ? 0 : DURATION, ease: EASE }}
              data-testid="storage-ring"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-5xl font-semibold tracking-tight tabular-nums">
            <CountUp to={Number.parseInt(percent, 10) || 0} label={percent} reduce={reduce} />
          </span>
          <span className="text-sm text-muted-foreground">used</span>
        </div>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        {formatBytes(usage.used)} of {formatBytes(usage.total)}
      </p>
      {label && (
        <p className="flex items-center gap-1.5 text-sm font-medium" style={{ color }}>
          <AlertTriangle className="size-4" aria-hidden />
          {label}
        </p>
      )}
    </div>
  )
}

function Breakdown({ usage, reduce }: { usage: StorageUsage; reduce: boolean }) {
  const [active, setActive] = useState<string | null>(null)

  const parts: Part[] = [
    ...CHART_ORDER.map((category) => ({
      key: category,
      label: CATEGORY_META[category].label,
      bytes: usage.byCategory[category].bytes,
      count: usage.byCategory[category].count,
      color: chartColor(category),
      href: `/files/${CATEGORY_META[category].slug}`,
    })),
    {
      key: "trash",
      label: "Trash",
      bytes: usage.trashed.bytes,
      count: usage.trashed.count,
      color: chartColor("trash"),
      href: "/trash",
    },
  ]
  const usedBytes = parts.reduce((sum, p) => sum + p.bytes, 0)
  const visible = parts.filter((p) => p.bytes > 0)
  const free = Math.max(0, usage.total - usage.used)

  return (
    <div className="min-w-0">
      <h3 className="text-sm font-medium">What&apos;s using space</h3>

      {visible.length > 0 ? (
        <motion.div
          className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full"
          style={{ originX: 0 }}
          initial={{ scaleX: reduce ? 1 : 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: reduce ? 0 : DURATION, ease: EASE }}
          aria-hidden
        >
          {visible.map((part) => (
            <Tooltip key={part.key}>
              <TooltipTrigger asChild>
                <span
                  data-segment={part.key}
                  className="block h-full min-w-1.5 transition-opacity duration-200 first:rounded-l-full last:rounded-r-full"
                  style={{
                    flexGrow: part.bytes,
                    flexBasis: 0,
                    backgroundColor: part.color,
                    opacity: active && active !== part.key ? 0.3 : 1,
                  }}
                  onMouseEnter={() => setActive(part.key)}
                  onMouseLeave={() => setActive(null)}
                />
              </TooltipTrigger>
              <TooltipContent>
                {part.label}: {formatBytes(part.bytes)} ({percentOf(part.bytes, usedBytes)})
              </TooltipContent>
            </Tooltip>
          ))}
        </motion.div>
      ) : (
        <div className="mt-3 h-2 rounded-full bg-muted" aria-hidden />
      )}

      <ul className="mt-4 grid gap-0.5" aria-label="Storage by type">
        {parts.map((part) => (
          <li key={part.key}>
            <Link
              href={part.href}
              className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)_auto_3rem] items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-accent focus-visible:bg-accent",
                active === part.key && "bg-accent",
              )}
              onMouseEnter={() => setActive(part.key)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(part.key)}
              onBlur={() => setActive(null)}
            >
              <span
                className="size-2.5 rounded-[3px]"
                style={{ backgroundColor: part.color }}
                aria-hidden
              />
              <span className="truncate">
                <span className="font-medium">{part.label}</span>{" "}
                <span className="text-muted-foreground tabular-nums">
                  {part.count} {part.count === 1 ? "file" : "files"}
                </span>
              </span>
              <span className="text-right tabular-nums">{formatBytes(part.bytes)}</span>
              <span className="text-right text-muted-foreground tabular-nums">
                {percentOf(part.bytes, usedBytes)}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <p className="mt-3 px-2 text-sm text-muted-foreground tabular-nums">
        {formatBytes(free)} free
      </p>
    </div>
  )
}

/**
 * Dashboard storage card: a radial meter of used space against the quota,
 * and beside it what that space is made of. The type split is a bar plus a
 * list rather than ring segments: at typical usage the segments would be
 * too thin to see, and the list gives exact figures for every type.
 */
export function StorageOverview({ usage }: { usage: StorageUsage }) {
  const reduce = useReducedMotion() ?? false

  return (
    <section
      aria-labelledby="storage-heading"
      className="grid gap-8 rounded-3xl glass p-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:p-8"
    >
      <h2 id="storage-heading" className="sr-only">
        Storage
      </h2>
      <RadialMeter usage={usage} reduce={reduce} />
      <Breakdown usage={usage} reduce={reduce} />
    </section>
  )
}
