import "server-only"

import { Account, AppwriteException, Client, Storage, TablesDB, Users } from "node-appwrite"

import { DomainError } from "@/lib/result"
import type { AppwriteConfig } from "@/server/config"

/** Admin client: API key, full access. Server-only; never sent to the browser. */
export function createAdminClient(config: AppwriteConfig) {
  const client = new Client()
    .setEndpoint(config.endpoint)
    .setProject(config.projectId)
    .setKey(config.apiKey)
  return {
    account: new Account(client),
    users: new Users(client),
    tablesDB: new TablesDB(client),
    storage: new Storage(client),
  }
}

/** Session client: acts as the signed-in user, so document permissions apply. */
export function createSessionClient(config: AppwriteConfig, sessionSecret: string) {
  const client = new Client()
    .setEndpoint(config.endpoint)
    .setProject(config.projectId)
    .setSession(sessionSecret)
  return {
    account: new Account(client),
    tablesDB: new TablesDB(client),
    storage: new Storage(client),
  }
}

/** Translate Appwrite exceptions into domain errors with user-facing copy. */
export function mapAppwriteError(error: unknown, context?: { invalidCodeOn401?: boolean }): never {
  if (error instanceof DomainError) throw error
  if (error instanceof AppwriteException) {
    switch (error.code) {
      case 401:
        if (context?.invalidCodeOn401) {
          throw new DomainError(
            "INVALID_CODE",
            "That code doesn't match or has expired. Check the email or request a new code.",
          )
        }
        throw new DomainError("UNAUTHORIZED", "Your session has ended. Sign in again.")
      case 403:
        throw new DomainError("FORBIDDEN", "You don't have access to that.")
      case 404:
        throw new DomainError("NOT_FOUND", "That item no longer exists.")
      case 409:
        throw new DomainError("CONFLICT", "That already exists.")
      case 429:
        throw new DomainError("RATE_LIMITED", "Too many attempts. Wait a minute and try again.")
    }
  }
  console.error("[stratus] appwrite error", error)
  throw new DomainError("UNAVAILABLE", "Storage is unreachable right now. Try again in a moment.")
}
