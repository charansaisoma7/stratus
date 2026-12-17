import "server-only"

import { env } from "@/lib/env"

export const SESSION_COOKIE = "stratus_session"
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30

export function isDemoMode() {
  return env.STRATUS_DEMO_MODE
}

const DEV_SIGNING_SECRET = "stratus-dev-only-signing-secret-do-not-use-in-production"

/** HMAC secret for demo sessions and share links. Required in production. */
export function getSigningSecret(): string {
  if (env.STRATUS_SIGNING_SECRET) return env.STRATUS_SIGNING_SECRET
  if (env.NODE_ENV === "production") {
    throw new Error(
      "STRATUS_SIGNING_SECRET is not set. Generate one with `openssl rand -base64 48`.",
    )
  }
  return DEV_SIGNING_SECRET
}

export type AppwriteConfig = {
  endpoint: string
  projectId: string
  apiKey: string
  databaseId: string
  bucketId: string
  tables: { users: string; files: string; folders: string; shares: string; activity: string }
}

export function requireAppwriteConfig(): AppwriteConfig {
  const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY } = env
  if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !APPWRITE_API_KEY) {
    throw new Error(
      "Appwrite is not configured. Set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_API_KEY, or set STRATUS_DEMO_MODE=true.",
    )
  }
  return {
    endpoint: APPWRITE_ENDPOINT,
    projectId: APPWRITE_PROJECT_ID,
    apiKey: APPWRITE_API_KEY,
    databaseId: env.APPWRITE_DATABASE_ID,
    bucketId: env.APPWRITE_BUCKET_ID,
    tables: {
      users: env.APPWRITE_USERS_TABLE_ID,
      files: env.APPWRITE_FILES_TABLE_ID,
      folders: env.APPWRITE_FOLDERS_TABLE_ID,
      shares: env.APPWRITE_SHARES_TABLE_ID,
      activity: env.APPWRITE_ACTIVITY_TABLE_ID,
    },
  }
}
