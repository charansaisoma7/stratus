"use client"

import { usePathname, useRouter } from "next/navigation"
import { useCallback } from "react"

/**
 * The query string most recently asked for. While a navigation is in flight
 * `window.location` still shows the old one, so two quick changes (typing,
 * then a filter) would otherwise overwrite each other.
 */
let requested: { pathname: string; search: string; at: number } | null = null
const PENDING_MS = 5000

/** Merge changes into the URL's query string; null or "" removes a key. */
export function useReplaceParams() {
  const router = useRouter()
  const pathname = usePathname()

  return useCallback(
    (changes: Record<string, string | null>) => {
      const current = window.location.search.slice(1)
      const pending =
        requested &&
        requested.pathname === pathname &&
        requested.search !== current &&
        Date.now() - requested.at < PENDING_MS
      const params = new URLSearchParams(pending ? requested!.search : current)
      for (const [key, value] of Object.entries(changes)) {
        if (value) params.set(key, value)
        else params.delete(key)
      }
      const search = params.toString()
      requested = { pathname, search, at: Date.now() }
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false })
    },
    [pathname, router],
  )
}
