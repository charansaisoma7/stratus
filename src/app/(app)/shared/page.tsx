import type { Metadata } from "next"

import { SharedTabs } from "@/components/files/shared-tabs"
import { PageHeader } from "@/components/page-header"
import { shareService } from "@/server/files"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "Shared" }

type Props = { searchParams: Promise<{ view?: string }> }

export default async function SharedPage({ searchParams }: Props) {
  const { view } = await searchParams
  const user = await requireUser()
  const shares = shareService()
  const [incoming, outgoing] = await Promise.all([
    shares.sharedWithMe(user),
    shares.sharedByMe(user),
  ])

  return (
    <>
      <PageHeader
        title="Shared"
        description="Files people shared with you, and the files you've shared with people or by link."
      />
      <SharedTabs
        view={view === "by-me" ? "by-me" : "with-me"}
        incoming={incoming}
        outgoing={outgoing}
      />
    </>
  )
}
