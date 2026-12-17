import { AppShell } from "@/components/layout/app-shell"
import { env } from "@/lib/env"
import { fileService } from "@/server/files"
import { isDemoMode, requireUser } from "@/server/session"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  const usage = await fileService().usage(user)

  return (
    <AppShell
      user={user}
      demoMode={isDemoMode()}
      storage={{ used: usage.used, total: usage.total }}
      maxUploadBytes={env.MAX_UPLOAD_BYTES}
    >
      {children}
    </AppShell>
  )
}
