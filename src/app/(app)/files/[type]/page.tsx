import { FileText, Film, ImageIcon, Package, type LucideIcon } from "lucide-react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { FileBrowser } from "@/components/files/file-browser"
import { UploadButton } from "@/components/files/upload-button"
import { SortMenu } from "@/components/files/sort-menu"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/states/empty-state"
import {
  CATEGORY_META,
  CATEGORY_ROUTES,
  formatBytes,
  isCategorySlug,
  type FileCategory,
} from "@/lib/file-types"
import { parseSort } from "@/lib/validation/files"
import { driveService, fileService, shareService } from "@/server/files"
import { requireUser } from "@/server/session"

const ICONS: Record<FileCategory, LucideIcon> = {
  document: FileText,
  image: ImageIcon,
  media: Film,
  other: Package,
}

const EMPTY_COPY: Record<FileCategory, string> = {
  document: "Upload a PDF, text file, spreadsheet or slide deck and it shows up here.",
  image: "Upload photos, screenshots or graphics and they show up here.",
  media: "Upload video or audio and it shows up here, ready to play.",
  other: "Archives and files of any other type show up here.",
}

type Props = {
  params: Promise<{ type: string }>
  searchParams: Promise<{ sort?: string }>
}

export function generateStaticParams() {
  return Object.keys(CATEGORY_ROUTES).map((type) => ({ type }))
}

export const dynamicParams = false

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { type } = await params
  if (!isCategorySlug(type)) return {}
  return { title: CATEGORY_META[CATEGORY_ROUTES[type]].label }
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ type }, { sort: rawSort }] = await Promise.all([params, searchParams])
  const sort = parseSort(rawSort)
  if (!isCategorySlug(type)) notFound()

  const category = CATEGORY_ROUTES[type]
  const meta = CATEGORY_META[category]
  const user = await requireUser()
  const files = await shareService().markShared(
    user,
    await driveService().locate(user, await fileService().list(user, { category, sort })),
  )
  const total = files.reduce((sum, f) => sum + f.size, 0)

  return (
    <>
      <PageHeader
        title={meta.label}
        description={
          files.length > 0
            ? `${files.length} ${files.length === 1 ? "file" : "files"} using ${formatBytes(total)}.`
            : meta.description
        }
        actions={files.length > 0 ? <SortMenu value={sort} /> : undefined}
      />
      <FileBrowser
        files={files}
        empty={
          <EmptyState
            icon={ICONS[category]}
            color={meta.colorVar}
            title={`No ${meta.label.toLowerCase()} yet`}
            description={EMPTY_COPY[category]}
            action={<UploadButton />}
          />
        }
      />
    </>
  )
}
