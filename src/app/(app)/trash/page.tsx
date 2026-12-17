import type { Metadata } from "next"

import { TrashView } from "@/components/files/trash-view"
import { PageHeader } from "@/components/page-header"
import { formatBytes } from "@/lib/file-types"
import { driveService, fileService } from "@/server/files"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "Trash" }

export default async function TrashPage() {
  const user = await requireUser()
  const drive = driveService()
  // The daily job purges everyone; this keeps the page right between runs.
  await drive.purgeExpiredFor(user)
  const [trash, usage] = await Promise.all([drive.listTrash(user), fileService().usage(user)])
  const held = usage.trashed.bytes

  return (
    <>
      <PageHeader
        title="Trash"
        description={`Deleted items stay here for ${trash.retentionDays} days, then they're removed for good. Restoring a folder brings back everything that was in it.${held > 0 ? ` The trash is using ${formatBytes(held)} of your storage.` : ""}`}
      />
      <TrashView folders={trash.folders} files={trash.files} retentionDays={trash.retentionDays} />
    </>
  )
}
