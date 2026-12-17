import "server-only"

import { env } from "@/lib/env"

import { getBackend } from "./adapters"
import { getSigningSecret } from "./config"
import { createActivityService } from "./services/activity-service"
import { createDriveService } from "./services/drive-service"
import { createFileService } from "./services/file-service"
import { createShareService } from "./services/share-service"

export function fileService() {
  return createFileService(getBackend(), {
    quotaBytes: env.STORAGE_QUOTA_BYTES,
    maxUploadBytes: env.MAX_UPLOAD_BYTES,
    signingSecret: getSigningSecret(),
  })
}

export function shareService() {
  return createShareService(getBackend(), {
    signingSecret: getSigningSecret(),
    appUrl: env.NEXT_PUBLIC_APP_URL,
  })
}

export function driveService() {
  return createDriveService(getBackend())
}

export function activityService() {
  return createActivityService(getBackend())
}
