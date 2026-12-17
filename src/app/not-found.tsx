import Link from "next/link"

import { LogoMark } from "@/components/brand/logo"
import { StrataBackground } from "@/components/layout/strata-background"
import { Button } from "@/components/ui/button"

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <StrataBackground />
      <LogoMark className="size-12" />
      <div>
        <h1 className="text-4xl font-semibold">Page not found</h1>
        <p className="mt-2 text-muted-foreground">
          The link may be broken, or the file was moved or deleted.
        </p>
      </div>
      <Button asChild size="lg">
        <Link href="/dashboard">Go to overview</Link>
      </Button>
    </main>
  )
}
