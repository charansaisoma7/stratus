import { fileHref, folderHref } from "@/lib/routes"
import type { ActivityItem, SessionUser } from "@/types/domain"

import type { ActivityRecord, Backend, NewActivityRecord } from "../adapters/types"

/** History older than this is deleted by the daily cron. */
export const ACTIVITY_RETENTION_DAYS = 90

/** Lines the dashboard shows. */
export const FEED_LIMIT = 12

const MAX_TEXT = 255

export type ActivityEntry = Pick<NewActivityRecord, "action" | "subjectType" | "subjectName"> &
  Partial<Pick<NewActivityRecord, "subjectId" | "count" | "detail">>

/**
 * Records one line of a user's history after a change has succeeded. Never
 * throws: the change already happened, and a missing history line must not
 * turn it into an error for the user. Failures are logged for the operator.
 */
export function activityLogger(backend: Backend) {
  return async function log(user: SessionUser, entry: ActivityEntry) {
    try {
      await backend.activity.record({
        ownerId: user.id,
        action: entry.action,
        subjectType: entry.subjectType,
        subjectId: entry.subjectId ?? null,
        subjectName: entry.subjectName.slice(0, MAX_TEXT),
        count: Math.max(1, entry.count ?? 1),
        detail: entry.detail?.slice(0, MAX_TEXT) ?? null,
      })
    } catch (error) {
      console.error(`[activity] could not record "${entry.action}" for ${user.id}`, error)
    }
  }
}

export function createActivityService(backend: Backend, options: { now?: () => number } = {}) {
  const now = options.now ?? Date.now

  /** Where each recorded subject lives now, if it still does. */
  async function resolveLinks(user: SessionUser, records: ActivityRecord[]) {
    const fileIds = [
      ...new Set(
        records.filter((r) => r.subjectType === "file" && r.subjectId).map((r) => r.subjectId!),
      ),
    ]
    const needsFolders = records.some((r) => r.subjectType === "folder")
    const [files, folders] = await Promise.all([
      Promise.all(fileIds.map((id) => backend.files.get(id))),
      needsFolders ? backend.folders.listByOwner(user.id) : Promise.resolve([]),
    ])
    const hrefs = new Map<string, string>()
    for (const file of files) {
      if (!file || file.ownerId !== user.id) continue
      hrefs.set(file.id, file.trashedAt ? "/trash" : fileHref(file))
    }
    for (const folder of folders) {
      hrefs.set(folder.id, folder.trashedAt ? "/trash" : folderHref(folder.id))
    }
    return hrefs
  }

  return {
    async feed(user: SessionUser, limit = FEED_LIMIT): Promise<ActivityItem[]> {
      const [records, incoming] = await Promise.all([
        backend.activity.listByOwner(user.id, limit),
        backend.shares.listByRecipient(user.email.toLowerCase()),
      ])
      const hrefs = await resolveLinks(user, records)

      const own: ActivityItem[] = records.map((r) => ({
        id: r.id,
        action: r.action,
        subjectType: r.subjectType,
        subjectName: r.subjectName,
        count: r.count,
        detail: r.detail,
        actor: null,
        at: r.createdAt,
        href:
          r.subjectType === "trash" ? null : r.subjectId ? (hrefs.get(r.subjectId) ?? null) : null,
      }))

      // Newest incoming shares only; their files must still be live.
      const recentIncoming = incoming
        .filter((s) => s.kind === "user" && s.ownerId !== user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
      const sharedFiles = await Promise.all(recentIncoming.map((s) => backend.files.get(s.fileId)))
      const received: ActivityItem[] = recentIncoming.flatMap((share, i) => {
        const file = sharedFiles[i]
        if (!file || file.trashedAt) return []
        return [
          {
            id: `received-${share.id}`,
            action: "received" as const,
            subjectType: "file" as const,
            subjectName: file.name,
            count: 1,
            detail: null,
            actor: file.ownerName,
            at: share.createdAt,
            href: "/shared",
          },
        ]
      })

      return [...own, ...received].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)
    },

    /** Delete history past the retention window, for every user. */
    async purgeExpired() {
      const cutoff = new Date(now() - ACTIVITY_RETENTION_DAYS * 86_400_000).toISOString()
      return backend.activity.deleteOlderThan(cutoff)
    },
  }
}
