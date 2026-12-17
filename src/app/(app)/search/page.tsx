import { SearchX, TextSearch } from "lucide-react"
import type { Metadata } from "next"

import { FileBrowser } from "@/components/files/file-browser"
import { SearchFilters } from "@/components/files/search-filters"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/states/empty-state"
import { CATEGORY_ROUTES, isCategorySlug } from "@/lib/file-types"
import { parseDateFilter, parseSort } from "@/lib/validation/files"
import { driveService, shareService } from "@/server/files"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "Search" }

type Props = {
  searchParams: Promise<{ q?: string; type?: string; since?: string; sort?: string }>
}

export default async function SearchPage({ searchParams }: Props) {
  const params = await searchParams
  const query = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100)
  const category =
    typeof params.type === "string" && isCategorySlug(params.type)
      ? CATEGORY_ROUTES[params.type]
      : undefined
  const since = parseDateFilter(params.since)
  const sort = parseSort(params.sort)
  const filtered = Boolean(query || category || since !== "any")

  const user = await requireUser()
  const found = filtered
    ? await driveService().search(user, { query, category, since, sort, limit: 100 })
    : { folders: [], files: [] }
  const results = { ...found, files: await shareService().markShared(user, found.files) }
  const count = results.folders.length + results.files.length

  return (
    <>
      <PageHeader
        title="Search"
        description={
          filtered
            ? `${count} ${count === 1 ? "result" : "results"}${query ? ` for "${query}"` : ""}.`
            : "Find files and folders by name, then narrow by type or date."
        }
      />
      <SearchFilters key={query} query={query} category={category} since={since} sort={sort} />
      {filtered ? (
        <FileBrowser
          folders={results.folders}
          files={results.files}
          empty={
            <EmptyState
              icon={SearchX}
              title="No matches"
              description="Check the spelling, try part of the name, or clear a filter."
            />
          }
        />
      ) : (
        <EmptyState
          icon={TextSearch}
          title="Search your drive"
          description="Start typing a name. Press Ctrl K (or ⌘ K) anywhere to search from any page."
        />
      )}
    </>
  )
}
