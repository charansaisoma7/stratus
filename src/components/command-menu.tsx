"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { FolderClosed, Loader2, Monitor, Moon, Search, Sun } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"

import { fileHref, folderHref } from "@/lib/routes"
import { useDebounced } from "@/lib/use-debounced"
import { searchAction } from "@/server/actions/folders"

import { FileTypeIcon } from "./files/file-type-icon"
import { ALL_NAV } from "./layout/nav-config"

const THEMES = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "Match system", icon: Monitor },
] as const

type CommandMenuContextValue = { open: boolean; setOpen: (open: boolean) => void }

const CommandMenuContext = createContext<CommandMenuContextValue | null>(null)

export function useCommandMenu() {
  const ctx = useContext(CommandMenuContext)
  if (!ctx) throw new Error("useCommandMenu must be used inside <CommandMenuProvider>")
  return ctx
}

export function CommandMenuProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const value = useMemo(() => ({ open, setOpen }), [open])

  return (
    <CommandMenuContext.Provider value={value}>
      {children}
      <CommandMenu />
    </CommandMenuContext.Provider>
  )
}

/** Where a search hit opens: a folder's page, or the file's folder with its preview open. */
function hitHref(
  hit: { kind: "file"; folderId: string | null; id: string } | { kind: "folder"; id: string },
) {
  return hit.kind === "folder" ? folderHref(hit.id) : fileHref(hit)
}

function CommandMenu() {
  const { open, setOpen } = useCommandMenu()
  const router = useRouter()
  const { setTheme } = useTheme()
  const [query, setQuery] = useState("")
  const term = useDebounced(query.trim(), 200)

  useEffect(() => {
    if (!open) setQuery("")
  }, [open])

  const search = useQuery({
    queryKey: ["quick-search", term],
    queryFn: async () => {
      const result = await searchAction({ query: term, limit: 8 })
      if (!result.ok) throw new Error(result.error.message)
      return result.data
    },
    enabled: open && term.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })

  const run = useCallback(
    (action: () => void) => {
      setOpen(false)
      action()
    },
    [setOpen],
  )

  // cmdk's own filter would hide server results that match on a part it can't see,
  // so filtering is done here: pages and themes by label, files by the server.
  const needle = query.trim().toLowerCase()
  const matches = (label: string) => !needle || label.toLowerCase().includes(needle)
  const pages = ALL_NAV.filter((item) => matches(item.label))
  const themes = THEMES.filter((t) => matches(`${t.label} theme`))
  const hits = term && search.data ? search.data : null
  const hitCount = hits ? hits.folders.length + hits.files.length : 0
  const searching = needle.length > 0 && (term !== query.trim() || search.isFetching)

  // Highlight the best hit when results arrive, not the "see all" row that was alone while loading.
  const [active, setActive] = useState("")
  const firstHit = hits?.folders[0]
    ? `folder-${hits.folders[0].id}`
    : hits?.files[0]
      ? `file-${hits.files[0].id}`
      : null
  useEffect(() => {
    if (firstHit) setActive(firstHit)
  }, [firstHit])

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search Stratus"
      description="Search files and jump to any page"
    >
      <Command shouldFilter={false} loop value={active} onValueChange={setActive}>
        <CommandInput
          placeholder="Search files and pages…"
          value={query}
          onValueChange={setQuery}
          maxLength={100}
        />
        <CommandList>
          {needle && !searching && hitCount === 0 && pages.length === 0 && themes.length === 0 && (
            <CommandEmpty>No matches. Try part of the name.</CommandEmpty>
          )}
          {needle && (
            <CommandGroup heading="Files and folders">
              {hits?.folders.map((folder) => (
                <CommandItem
                  key={folder.id}
                  value={`folder-${folder.id}`}
                  onSelect={() =>
                    run(() => router.push(hitHref({ kind: "folder", id: folder.id })))
                  }
                >
                  <FolderClosed style={{ color: "var(--ft-folder)" }} />
                  <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                  <span className="max-w-[45%] truncate pl-4 text-xs text-muted-foreground">
                    {folder.location}
                  </span>
                </CommandItem>
              ))}
              {hits?.files.map((file) => (
                <CommandItem
                  key={file.id}
                  value={`file-${file.id}`}
                  onSelect={() =>
                    run(() =>
                      router.push(hitHref({ kind: "file", id: file.id, folderId: file.folderId })),
                    )
                  }
                >
                  <FileTypeIcon
                    name={file.name}
                    className="size-6 rounded-md"
                    iconClassName="size-3.5"
                  />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="max-w-[45%] truncate pl-4 text-xs text-muted-foreground">
                    {file.location}
                  </span>
                </CommandItem>
              ))}
              <CommandItem
                value="search-all"
                onSelect={() =>
                  run(() => router.push(`/search?q=${encodeURIComponent(query.trim())}`))
                }
              >
                {searching ? <Loader2 className="animate-spin" /> : <Search />}
                <span className="truncate">
                  {searching
                    ? "Searching…"
                    : hitCount > 0
                      ? `See all results for "${query.trim()}"`
                      : `Search for "${query.trim()}" with filters`}
                </span>
              </CommandItem>
            </CommandGroup>
          )}
          {pages.length > 0 && (
            <>
              {needle && <CommandSeparator />}
              <CommandGroup heading="Go to">
                {pages.map((item) => (
                  <CommandItem
                    key={item.href}
                    value={`go ${item.href}`}
                    onSelect={() => run(() => router.push(item.href))}
                  >
                    <item.icon style={item.color ? { color: item.color } : undefined} />
                    {item.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
          {themes.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Theme">
                {themes.map((t) => (
                  <CommandItem
                    key={t.value}
                    value={`theme ${t.value}`}
                    onSelect={() => run(() => setTheme(t.value))}
                  >
                    <t.icon /> {t.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
