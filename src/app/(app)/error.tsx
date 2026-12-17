"use client"

import { CloudOff } from "lucide-react"
import { useEffect } from "react"

import { EmptyState } from "@/components/states/empty-state"
import { Button } from "@/components/ui/button"

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <EmptyState
      icon={CloudOff}
      color="var(--destructive)"
      title="This page didn't load"
      description="Stratus couldn't reach your files. Check your connection, then try again."
      action={
        <Button size="lg" onClick={reset}>
          Try again
        </Button>
      }
    />
  )
}
