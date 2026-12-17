"use client"

import type { Result } from "@/lib/result"
import { completeUploadAction, createUploadAction } from "@/server/actions/files"
import type { UploadTarget } from "@/server/adapters/types"
import type { FileItem } from "@/types/domain"

export class UploadError extends Error {}

type Progress = (fraction: number) => void

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new UploadError(result.error.message)
  return result.data
}

/** Demo strategy: PUT the raw bytes to our own route, with XHR for progress events. */
function putToServer(file: File, intent: string, onProgress: Progress, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("PUT", "/api/upload")
    xhr.setRequestHeader("x-upload-intent", intent)
    xhr.setRequestHeader("content-type", "application/octet-stream")
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      let message = "The upload failed. Try again."
      try {
        message = JSON.parse(xhr.responseText)?.error?.message ?? message
      } catch {}
      reject(new UploadError(message))
    }
    xhr.onerror = () => reject(new UploadError("The connection dropped. Try again."))
    xhr.onabort = () => reject(new DOMException("Upload canceled", "AbortError"))
    signal.addEventListener("abort", () => xhr.abort(), { once: true })
    xhr.send(file)
  })
}

/** Appwrite strategy: the browser uploads straight to the bucket with a short-lived JWT. */
async function putToAppwrite(
  file: File,
  storageId: string,
  target: Extract<UploadTarget, { strategy: "appwrite" }>,
  ownerId: string,
  onProgress: Progress,
  signal: AbortSignal,
) {
  const { Client, Storage, Permission, Role } = await import("appwrite")
  const client = new Client()
    .setEndpoint(target.endpoint)
    .setProject(target.projectId)
    .setJWT(target.jwt)
  if (signal.aborted) throw new DOMException("Upload canceled", "AbortError")
  const owner = Role.user(ownerId)
  await new Storage(client).createFile({
    bucketId: target.bucketId,
    fileId: storageId,
    file,
    permissions: [Permission.read(owner), Permission.update(owner), Permission.delete(owner)],
    onProgress: (p) => onProgress(p.progress / 100),
  })
}

/**
 * Upload one file end to end: ask the server for a ticket (validation, quota),
 * send the bytes, then confirm so the server records the file.
 */
export async function uploadFile(
  file: File,
  options: { ownerId: string; folderId?: string | null; onProgress: Progress; signal: AbortSignal },
): Promise<FileItem> {
  const ticket = unwrap(
    await createUploadAction({ name: file.name, size: file.size, folderId: options.folderId }),
  )
  if (ticket.target.strategy === "appwrite") {
    await putToAppwrite(
      file,
      ticket.storageId,
      ticket.target,
      options.ownerId,
      options.onProgress,
      options.signal,
    )
  } else {
    await putToServer(file, ticket.intent, options.onProgress, options.signal)
  }
  options.onProgress(1)
  return unwrap(await completeUploadAction({ intent: ticket.intent }))
}
