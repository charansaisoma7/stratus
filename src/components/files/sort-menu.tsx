"use client"

import { ArrowDownUp } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useReplaceParams } from "@/lib/use-url-params"
import type { FileSort } from "@/types/domain"

export const SORT_LABELS: Record<FileSort, string> = {
  "date-desc": "Newest first",
  "date-asc": "Oldest first",
  "name-asc": "Name, A to Z",
  "name-desc": "Name, Z to A",
  "size-desc": "Largest first",
  "size-asc": "Smallest first",
}

/** Sort lives in the URL (?sort=) so it survives reloads and is shareable. */
export function SortMenu({ value }: { value: FileSort }) {
  const update = useReplaceParams()
  const select = (next: string) => update({ sort: next === "date-desc" ? null : next })

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="lg" aria-label={`Sort: ${SORT_LABELS[value]}`}>
          <ArrowDownUp aria-hidden />
          <span className="max-sm:sr-only">{SORT_LABELS[value]}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Sort by</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={value} onValueChange={select}>
          {Object.entries(SORT_LABELS).map(([key, label]) => (
            <DropdownMenuRadioItem key={key} value={key}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
