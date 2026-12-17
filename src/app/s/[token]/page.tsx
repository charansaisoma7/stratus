import { Clock, Download, Link2Off } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"

import { Logo } from "@/components/brand/logo"
import { FilePreview } from "@/components/files/file-preview"
import { FileTypeIcon } from "@/components/files/file-type-icon"
import { StrataBackground } from "@/components/layout/strata-background"
import { EmptyState } from "@/components/states/empty-state"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { formatBytes } from "@/lib/file-types"
import { formatDateTime } from "@/lib/format"
import { shareService } from "@/server/files"
import { RATE_LIMITS, checkRateLimit, clientIp } from "@/server/rate-limit"

export const dynamic = "force-dynamic"

// The URL is the secret: no indexing, no Referer to other sites.
export const metadata: Metadata = {
  title: "Shared file",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

type Props = { params: Promise<{ token: string }> }

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <StrataBackground />
      <header className="flex h-16 items-center justify-between px-4 sm:px-6">
        <Link href="/" aria-label="Stratus home">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 justify-center px-4 pt-4 pb-12 sm:px-6">
        <div className="w-full max-w-4xl">{children}</div>
      </main>
    </div>
  )
}

export default async function PublicLinkPage({ params }: Props) {
  const { token } = await params

  if (!checkRateLimit(`link-ip:${await clientIp()}`, RATE_LIMITS.publicLinkPerIp).ok) {
    return (
      <Frame>
        <EmptyState
          icon={Clock}
          title="Too many requests"
          description="Wait a minute, then reload the page."
        />
      </Frame>
    )
  }

  const link = await shareService().resolveLink(token)

  if (link.status !== "ok") {
    return (
      <Frame>
        <EmptyState
          icon={link.status === "expired" ? Clock : Link2Off}
          title={link.status === "expired" ? "This link has expired" : "This link doesn't work"}
          description={
            link.status === "expired"
              ? `Ask ${link.ownerName ?? "the person who shared it"} for a new link.`
              : "It may have been revoked, or the file was deleted. Check you copied the whole link."
          }
        />
      </Frame>
    )
  }

  const { file, share } = link
  const base = `/api/links/${encodeURIComponent(token)}/content`

  return (
    <Frame>
      <article className="grid gap-4 rounded-3xl glass p-4 sm:p-6">
        <header className="flex flex-wrap items-start gap-3">
          <FileTypeIcon name={file.name} />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xl font-semibold [overflow-wrap:anywhere]">
              {file.name}
            </h1>
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatBytes(file.size)}, shared by {file.ownerName}
            </p>
          </div>
          <Button size="lg" asChild>
            <a href={`${base}?download=1`} download>
              <Download aria-hidden />
              Download
            </a>
          </Button>
        </header>

        {/* Only what the preview needs crosses to the client: no ids or storage keys. */}
        <FilePreview
          file={{ name: file.name, size: file.size, extension: file.extension }}
          src={base}
          downloadHref={`${base}?download=1`}
        />

        <p className="text-xs text-muted-foreground">
          This link works until{" "}
          <time dateTime={share.expiresAt!} suppressHydrationWarning>
            {formatDateTime(share.expiresAt!)}
          </time>
          . Anyone who has it can view and download this file.
        </p>
      </article>
    </Frame>
  )
}
