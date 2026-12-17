"use client"

import { CalendarDays, Search, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { CATEGORY_META, FILE_CATEGORIES, type FileCategory } from "@/lib/file-types"
import { useDebounced } from "@/lib/use-debounced"
import { useReplaceParams } from "@/lib/use-url-params"
import { cn } from "@/lib/utils"
import type { DateFilter, FileSort } from "@/types/domain"

import { SortMenu } from "./sort-menu"

const DATE_LABELS: Record<DateFilter, string> = {
  any: "Any time",
  "7d": "Past 7 days",
  "30d": "Past 30 days",
  "365d": "Past year",
}

/** Query, type, date and sort, all kept in the URL. */
export function SearchFilters({
  query,
  category,
  since,
  sort,
}: {
  query: string
  category?: FileCategory
  since: DateFilter
  sort: FileSort
}) {
  const update = useReplaceParams()
  const [text, setText] = useState(query)
  const debounced = useDebounced(text, 300)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (debounced.trim() !== query) update({ q: debounced.trim() || null })
    // Only the debounced text should trigger this, not a new `query` prop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])

  return (
    <div className="mb-8 grid gap-4">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          update({ q: text.trim() || null })
        }}
      >
        <InputGroup className="h-12 rounded-xl glass">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            ref={inputRef}
            type="search"
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Search by file or folder name"
            aria-label="Search by file or folder name"
            maxLength={100}
            className="text-base"
          />
          {text && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label="Clear search"
                onClick={() => {
                  setText("")
                  update({ q: null })
                  inputRef.current?.focus()
                }}
              >
                <X />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="File type" className="flex flex-wrap gap-2">
          {[undefined, ...FILE_CATEGORIES].map((value) => {
            const active = value === category
            const label = value ? CATEGORY_META[value].label : "All types"
            return (
              <button
                key={value ?? "all"}
                type="button"
                aria-pressed={active}
                onClick={() => update({ type: value ? CATEGORY_META[value].slug : null })}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-transparent bg-foreground text-background"
                    : "border-border/70 text-muted-foreground hover:text-foreground",
                )}
              >
                {value && (
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ background: CATEGORY_META[value].colorVar }}
                  />
                )}
                {label}
              </button>
            )
          })}
        </div>

        <div className="ml-auto flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="lg" aria-label={`Date: ${DATE_LABELS[since]}`}>
                <CalendarDays aria-hidden />
                <span className="max-sm:sr-only">{DATE_LABELS[since]}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuRadioGroup
                value={since}
                onValueChange={(value) => update({ since: value === "any" ? null : value })}
              >
                {Object.entries(DATE_LABELS).map(([key, label]) => (
                  <DropdownMenuRadioItem key={key} value={key}>
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <SortMenu value={sort} />
        </div>
      </div>
    </div>
  )
}
