import { FolderClosed } from "lucide-react"
import type { Metadata } from "next"

import { FileBrowser } from "@/components/files/file-browser"
import { NewFolderButton } from "@/components/files/folder-dialogs"
import { SortMenu } from "@/components/files/sort-menu"
import { UploadButton } from "@/components/files/upload-button"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/states/empty-state"
import { parseSort } from "@/lib/validation/files"
import { driveService, fileService, shareService } from "@/server/files"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "My files" }

type Props = { searchParams: Promise<{ sort?: string; file?: string }> }

export default async function MyFilesPage({ searchParams }: Props) {
  const { sort: rawSort, file } = await searchParams
  const sort = parseSort(rawSort)
  const user = await requireUser()
  const drive = driveService()
  const [folders, files] = await Promise.all([
    drive.listFolders(user, null, sort),
    fileService()
      .list(user, { folderId: null, sort })
      .then((list) => shareService().markShared(user, list)),
  ])

  return (
    <>
      <PageHeader
        title="My files"
        description="Everything you upload lives here. Drag files onto a folder to move them."
        actions={
          <>
            <NewFolderButton parentId={null} />
            <SortMenu value={sort} />
          </>
        }
      />
      <FileBrowser
        folders={folders}
        files={files}
        folderId={null}
        openFileId={file}
        empty={
          <EmptyState
            icon={FolderClosed}
            color="var(--ft-folder)"
            title="Your drive is empty"
            description="Upload files with the button below, or drag them anywhere onto this page."
            action={<UploadButton />}
          />
        }
      />
    </>
  )
}
