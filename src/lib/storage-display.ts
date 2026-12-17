/** Text and state for the storage chart. Pure, so the edge cases are tested. */

export type StorageLevel = "ok" | "low" | "almost-full" | "full"

/** Share of the quota used, 0 to 1. */
export function usedRatio(used: number, total: number) {
  return total > 0 ? Math.min(1, Math.max(0, used / total)) : 0
}

/** Thresholds for the meter's color, each also said in words. */
export function storageLevel(used: number, total: number): StorageLevel {
  const ratio = usedRatio(used, total)
  if (ratio >= 1) return "full"
  if (ratio >= 0.95) return "almost-full"
  if (ratio >= 0.8) return "low"
  return "ok"
}

/**
 * A whole percentage, except that anything above zero but under 1% reads
 * "<1%" rather than a misleading "0%", and nothing under 100% reads "100%".
 */
export function percentOf(part: number, whole: number) {
  if (whole <= 0 || part <= 0) return "0%"
  const pct = (part / whole) * 100
  if (pct < 1) return "<1%"
  if (pct >= 100) return "100%"
  return `${Math.min(99, Math.round(pct))}%`
}
