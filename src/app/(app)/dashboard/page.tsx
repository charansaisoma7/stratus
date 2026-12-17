import { UploadCloud } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"

import { ActivityFeed } from "@/components/dashboard/activity-feed"
import { StorageOverview } from "@/components/dashboard/storage-overview"
import { FileBrowser } from "@/components/files/file-browser"
import { UploadButton } from "@/components/files/upload-button"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/states/empty-state"
import { activityService, driveService, fileService, shareService } from "@/server/files"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "Overview" }

const RECENT_COUNT = 6

function greeting(name: string) {
  const first = name.trim().split(/\s+/)[0]
  return first ? `Welcome back, ${first}` : "Welcome back"
}

export default async function DashboardPage() {
  const user = await requireUser()
  const service = fileService()
  const [usage, latest, activity] = await Promise.all([
    service.usage(user),
    service.list(user, { limit: RECENT_COUNT }),
    activityService().feed(user),
  ])
  const recent = await shareService().markShared(user, await driveService().locate(user, latest))

  return (
    <>
      <PageHeader title={greeting(user.name)} description="Your storage at a glance." />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] xl:items-start">
        <div className="grid min-w-0 gap-8">
          <StorageOverview usage={usage} />

          <section aria-labelledby="recent">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 id="recent" className="text-xl font-semibold">
                Recent uploads
              </h2>
              {recent.length > 0 && (
                <Link href="/files" className="text-sm font-medium text-primary hover:underline">
                  See all files
                </Link>
              )}
            </div>
            <FileBrowser
              files={recent}
              empty={
                <EmptyState
                  icon={UploadCloud}
                  title="Nothing uploaded yet"
                  description="Files you upload appear here with their type, size and when they were added."
                  action={<UploadButton />}
                />
              }
            />
          </section>
        </div>

        <ActivityFeed items={activity} now={Date.now()} />
      </div>
    </>
  )
}
