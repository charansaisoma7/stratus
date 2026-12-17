import { ChevronRight, HardDrive } from "lucide-react"
import Link from "next/link"

import { folderHref } from "@/lib/routes"
import type { Crumb } from "@/types/domain"

/** My files / Projects / Q4 planning. The last crumb is the current page. */
export function Breadcrumbs({ trail }: { trail: Crumb[] }) {
  const items = [{ id: null as string | null, name: "My files" }, ...trail]
  return (
    <nav aria-label="Breadcrumb" className="mb-2">
      <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        {items.map((crumb, i) => {
          const last = i === items.length - 1
          const href = crumb.id ? folderHref(crumb.id) : "/files"
          return (
            <li key={crumb.id ?? "root"} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight className="size-3.5 shrink-0" aria-hidden />}
              {last ? (
                <span aria-current="page" className="truncate font-medium text-foreground">
                  {crumb.name}
                </span>
              ) : (
                <Link
                  href={href}
                  className="flex items-center gap-1.5 truncate rounded-md px-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {i === 0 && <HardDrive className="size-3.5" aria-hidden />}
                  {crumb.name}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
