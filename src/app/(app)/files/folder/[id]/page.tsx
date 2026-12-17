import { FolderOpen } from "lucide-react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Breadcrumbs } from "@/components/files/breadcrumbs"
import { FileBrowser } from "@/components/files/file-browser"
import { NewFolderButton } from "@/components/files/folder-dialogs"
import { SortMenu } from "@/components/files/sort-menu"
import { UploadButton } from "@/components/files/upload-button"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/states/empty-state"
import { DomainError } from "@/lib/result"
import { idSchema, parseSort } from "@/lib/validation/files"
import { driveService, fileService, shareService } from "@/server/files"
import { getCurrentUser, requireUser } from "@/server/session"

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ sort?: string; file?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const user = await getCurrentUser()
  if (!user || !idSchema.safeParse(id).success) return {}
  try {
    return { title: (await driveService().getFolder(user, id)).name }
  } catch {
    return {}
  }
}

export default async function FolderPage({ params, searchParams }: Props) {
  const [{ id }, { sort: rawSort, file }] = await Promise.all([params, searchParams])
  if (!idSchema.safeParse(id).success) notFound()
  const sort = parseSort(rawSort)
  const user = await requireUser()
  const drive = driveService()

  let trail
  try {
    trail = await drive.breadcrumbs(user, id)
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") notFound()
    throw error
  }
  const [folders, files] = await Promise.all([
    drive.listFolders(user, id, sort),
    fileService()
      .list(user, { folderId: id, sort })
      .then((list) => shareService().markShared(user, list)),
  ])
  const folder = trail.at(-1)!

  return (
    <>
      <Breadcrumbs trail={trail} />
      <PageHeader
        title={folder.name}
        actions={
          <>
            <NewFolderButton parentId={id} />
            <SortMenu value={sort} />
          </>
        }
      />
      <FileBrowser
        folders={folders}
        files={files}
        folderId={id}
        openFileId={file}
        empty={
          <EmptyState
            icon={FolderOpen}
            color="var(--ft-folder)"
            title="This folder is empty"
            description="Upload files here, drop them onto this page, or move files in from another folder."
            action={<UploadButton />}
          />
        }
      />
    </>
  )
}
