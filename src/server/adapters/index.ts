import "server-only"

import { getSigningSecret, isDemoMode, requireAppwriteConfig } from "@/server/config"

import { createAppwriteBackend } from "./appwrite"
import { createDemoBackend } from "./demo"
import type { Backend } from "./types"

let cached: Backend | undefined

/** The active backend: demo (in-memory, seeded) or Appwrite, chosen by env. */
export function getBackend(): Backend {
  cached ??= isDemoMode()
    ? createDemoBackend(getSigningSecret())
    : createAppwriteBackend(requireAppwriteConfig())
  return cached
}

export type { Backend } from "./types"
