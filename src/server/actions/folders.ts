"use server"

import { ok, toResultError, type Result } from "@/lib/result"
import {
  createFolderSchema,
  fileIdInputSchema,
  moveFolderSchema,
  renameFolderSchema,
  searchSchema,
  type CreateFolderInput,
  type SearchInput,
} from "@/lib/validation/files"
import { driveService } from "@/server/files"
import { RATE_LIMITS, enforceRateLimit } from "@/server/rate-limit"
import { requireUser } from "@/server/session"
import type { FolderItem, FolderOption, SearchResults } from "@/types/domain"

import { mutate, revalidateFiles, validationFailure } from "./shared"

export async function createFolderAction(input: CreateFolderInput): Promise<Result<FolderItem>> {
  return mutate(createFolderSchema, input, (user, { name, parentId }) =>
    driveService().createFolder(user, name, parentId),
  )
}

export async function renameFolderAction(input: {
  id: string
  name: string
}): Promise<Result<FolderItem>> {
  return mutate(renameFolderSchema, input, (user, { id, name }) =>
    driveService().renameFolder(user, id, name),
  )
}

export async function moveFolderAction(input: {
  id: string
  parentId: string | null
}): Promise<Result<FolderItem>> {
  return mutate(moveFolderSchema, input, (user, { id, parentId }) =>
    driveService().moveFolder(user, id, parentId),
  )
}

export async function trashFolderAction(input: {
  id: string
}): Promise<Result<{ folder: FolderItem; files: number }>> {
  return mutate(fileIdInputSchema, input, (user, { id }) => driveService().trashFolder(user, id))
}

export async function restoreFolderAction(input: {
  id: string
}): Promise<Result<{ movedToRoot: boolean; renamed: string | null }>> {
  return mutate(fileIdInputSchema, input, (user, { id }) => driveService().restoreFolder(user, id))
}

export async function deleteFolderForeverAction(input: {
  id: string
}): Promise<Result<{ folders: number; files: number }>> {
  return mutate(fileIdInputSchema, input, (user, { id }) =>
    driveService().deleteFolderForever(user, id),
  )
}

export async function emptyTrashAction(): Promise<Result<{ folders: number; files: number }>> {
  try {
    const user = await requireUser()
    enforceRateLimit(`files:${user.id}`, RATE_LIMITS.fileMutationsPerUser)
    const done = await driveService().emptyTrash(user)
    revalidateFiles()
    return ok(done)
  } catch (error) {
    return toResultError(error)
  }
}

/** Folder list for the move picker. */
export async function folderOptionsAction(): Promise<Result<FolderOption[]>> {
  try {
    const user = await requireUser()
    return ok(await driveService().folderOptions(user))
  } catch (error) {
    return toResultError(error)
  }
}

/** Quick search for the command palette. */
export async function searchAction(input: SearchInput): Promise<Result<SearchResults>> {
  const parsed = searchSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  try {
    const user = await requireUser()
    enforceRateLimit(`search:${user.id}`, RATE_LIMITS.searchPerUser)
    return ok(await driveService().search(user, parsed.data))
  } catch (error) {
    return toResultError(error)
  }
}
