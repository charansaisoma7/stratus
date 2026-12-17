"use server"

import { ok, toResultError, type Result } from "@/lib/result"
import {
  completeUploadSchema,
  createUploadSchema,
  fileIdInputSchema,
  moveFilesSchema,
  renameFileSchema,
  type CreateUploadInput,
  type RenameFileInput,
} from "@/lib/validation/files"
import { driveService, fileService } from "@/server/files"
import { RATE_LIMITS, enforceRateLimit } from "@/server/rate-limit"
import type { UploadTicket } from "@/server/services/file-service"
import { requireUser } from "@/server/session"
import type { FileItem } from "@/types/domain"

import { mutate, revalidateFiles, validationFailure } from "./shared"

export async function createUploadAction(input: CreateUploadInput): Promise<Result<UploadTicket>> {
  const parsed = createUploadSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  try {
    const user = await requireUser()
    enforceRateLimit(`upload:${user.id}`, RATE_LIMITS.uploadsPerUser)
    return ok(await fileService().createUpload(user, parsed.data))
  } catch (error) {
    return toResultError(error)
  }
}

export async function completeUploadAction(input: { intent: string }): Promise<Result<FileItem>> {
  const parsed = completeUploadSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  try {
    const user = await requireUser()
    const file = await fileService().completeUpload(user, parsed.data.intent)
    revalidateFiles()
    return ok(file)
  } catch (error) {
    return toResultError(error)
  }
}

export async function renameFileAction(input: RenameFileInput): Promise<Result<FileItem>> {
  const parsed = renameFileSchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  try {
    const user = await requireUser()
    enforceRateLimit(`files:${user.id}`, RATE_LIMITS.fileMutationsPerUser)
    const file = await fileService().rename(user, parsed.data.id, parsed.data.name)
    revalidateFiles()
    return ok(file)
  } catch (error) {
    return toResultError(error)
  }
}

export async function trashFileAction(input: { id: string }): Promise<Result<FileItem>> {
  return mutate(fileIdInputSchema, input, (user, { id }) => driveService().trashFile(user, id))
}

export async function restoreFileAction(input: {
  id: string
}): Promise<Result<{ file: FileItem; movedToRoot: boolean }>> {
  return mutate(fileIdInputSchema, input, (user, { id }) => driveService().restoreFile(user, id))
}

export async function deleteFileForeverAction(input: {
  id: string
}): Promise<Result<{ id: string }>> {
  return mutate(fileIdInputSchema, input, async (user, { id }) => {
    await driveService().deleteFileForever(user, id)
    return { id }
  })
}

export async function moveFilesAction(input: {
  ids: string[]
  folderId: string | null
}): Promise<Result<FileItem[]>> {
  return mutate(moveFilesSchema, input, (user, { ids, folderId }) =>
    driveService().moveFiles(user, ids, folderId),
  )
}
