"use server"

import { ok, toResultError, type Result } from "@/lib/result"
import {
  createLinkSchema,
  linkExpirySchemaInput,
  shareIdSchema,
  sharePersonSchema,
  sharingQuerySchema,
} from "@/lib/validation/shares"
import { shareService } from "@/server/files"
import { RATE_LIMITS, enforceRateLimit } from "@/server/rate-limit"
import { requireUser } from "@/server/session"
import type { FileSharing, LinkExpiry } from "@/types/domain"

import { mutate, validationFailure } from "./shared"

export async function getSharingAction(input: { fileId: string }): Promise<Result<FileSharing>> {
  const parsed = sharingQuerySchema.safeParse(input)
  if (!parsed.success) return validationFailure(parsed.error)
  try {
    const user = await requireUser()
    return ok(await shareService().getSharing(user, parsed.data.fileId))
  } catch (error) {
    return toResultError(error)
  }
}

/** Adding people and minting links get a tighter limit than other file changes. */
function limitSharing(userId: string) {
  enforceRateLimit(`shares:${userId}`, RATE_LIMITS.sharesPerUser)
}

export async function sharePersonAction(input: {
  fileId: string
  email: string
}): Promise<Result<FileSharing>> {
  return mutate(sharePersonSchema, input, (user, { fileId, email }) => {
    limitSharing(user.id)
    return shareService().addPerson(user, fileId, email)
  })
}

export async function removePersonAction(input: {
  id: string
}): Promise<Result<{ fileId: string }>> {
  return mutate(shareIdSchema, input, (user, { id }) => shareService().removePerson(user, id))
}

export async function createLinkAction(input: {
  fileId: string
  expiry: LinkExpiry
}): Promise<Result<FileSharing>> {
  return mutate(createLinkSchema, input, (user, { fileId, expiry }) => {
    limitSharing(user.id)
    return shareService().createLink(user, fileId, expiry)
  })
}

export async function setLinkExpiryAction(input: {
  id: string
  expiry: LinkExpiry
}): Promise<Result<FileSharing>> {
  return mutate(linkExpirySchemaInput, input, (user, { id, expiry }) =>
    shareService().setLinkExpiry(user, id, expiry),
  )
}

export async function revokeLinkAction(input: { id: string }): Promise<Result<FileSharing>> {
  return mutate(shareIdSchema, input, (user, { id }) => shareService().revokeLink(user, id))
}
