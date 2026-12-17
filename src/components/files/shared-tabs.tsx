"use client"

import { Inbox, Send } from "lucide-react"
import { usePathname, useRouter } from "next/navigation"

import { EmptyState } from "@/components/states/empty-state"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { IncomingShare, OutgoingShare } from "@/types/domain"

import { RECIPIENT_ACTIONS } from "./file-card"
import { FileBrowser } from "./file-browser"

export type SharedView = "with-me" | "by-me"

function describeOutgoing(item: OutgoingShare) {
  const parts: string[] = []
  if (item.people > 0) parts.push(item.people === 1 ? "1 person" : `${item.people} people`)
  if (item.link) parts.push(item.link.expired ? "expired link" : "public link")
  const text = parts.join(" and ")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function SharedTabs({
  view,
  incoming,
  outgoing,
}: {
  view: SharedView
  incoming: IncomingShare[]
  outgoing: OutgoingShare[]
}) {
  const router = useRouter()
  const pathname = usePathname()

  return (
    <Tabs
      defaultValue={view}
      onValueChange={(next) =>
        router.replace(next === "by-me" ? `${pathname}?view=by-me` : pathname, { scroll: false })
      }
      className="gap-6"
    >
      <TabsList aria-label="Shared files">
        <TabsTrigger value="with-me" className="px-4">
          With you ({incoming.length})
        </TabsTrigger>
        <TabsTrigger value="by-me" className="px-4">
          By you ({outgoing.length})
        </TabsTrigger>
      </TabsList>

      <TabsContent value="with-me">
        <FileBrowser
          files={incoming.map((f) => ({ ...f, subtitle: `Shared by ${f.ownerName}` }))}
          actions={RECIPIENT_ACTIONS}
          empty={
            <EmptyState
              icon={Inbox}
              title="Nothing shared with you yet"
              description="When someone shares a file with your email address, it shows up here."
            />
          }
        />
      </TabsContent>

      <TabsContent value="by-me">
        <FileBrowser
          files={outgoing.map((f) => ({ ...f, shared: true, subtitle: describeOutgoing(f) }))}
          empty={
            <EmptyState
              icon={Send}
              title="You haven't shared anything"
              description="Open a file's menu and choose Share to add people or create a link."
            />
          }
        />
      </TabsContent>
    </Tabs>
  )
}
