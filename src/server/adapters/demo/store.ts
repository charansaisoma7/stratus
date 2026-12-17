import { getCategory, getExtension } from "@/lib/file-types"

import type { ActivityRecord, FileRecord, FolderRecord, ShareRecord, UserProfile } from "../types"
import { makeChordWav, makePdf, makeStrataPng, makeSunsetSvg, makeZip, text } from "./seed-content"

/**
 * In-memory data for demo mode. Lives on globalThis so dev hot-reloads keep
 * it. It is per server instance and resets on restart: demo data is
 * deliberately ephemeral. Sessions are signed tokens, so sign-in survives
 * restarts even when the store does not.
 */

export const DEMO_USER = {
  id: "demo-profile",
  accountId: "demo-account",
  email: "demo@example.com",
  fullName: "Mira Okafor",
  avatarUrl: null,
  createdAt: "2026-11-02T09:30:00.000Z",
} as const satisfies UserProfile

/** A second account that shares files with the demo user. */
export const DEMO_TEAMMATE = {
  id: "demo-teammate-profile",
  accountId: "demo-teammate",
  email: "jonas@example.com",
  fullName: "Jonas Reyes",
  avatarUrl: null,
  createdAt: "2026-10-12T14:00:00.000Z",
} as const satisfies UserProfile

/** Cap on bytes held in memory across all demo users. */
export const DEMO_MEMORY_LIMIT_BYTES = 256 * 1024 ** 2

export type PendingCode = {
  email: string
  accountId: string
  code: string
  expiresAt: number
  attempts: number
}

export type DemoStore = {
  users: Map<string, UserProfile>
  codes: Map<string, PendingCode>
  revokedSessions: Set<string>
  files: Map<string, FileRecord>
  folders: Map<string, FolderRecord>
  shares: Map<string, ShareRecord>
  activity: ActivityRecord[]
  blobs: Map<string, Uint8Array>
}

type SeedFile = {
  name: string
  daysAgo: number
  bytes: () => Uint8Array
  folder?: string
  trashedDaysAgo?: number
}

const SEED_FOLDERS: { id: string; name: string; parentId: string | null; daysAgo: number }[] = [
  { id: "fold-projects", name: "Projects", parentId: null, daysAgo: 20 },
  { id: "fold-q4", name: "Q4 planning", parentId: "fold-projects", daysAgo: 12 },
  { id: "fold-photos", name: "Photos", parentId: null, daysAgo: 18 },
]

const SEED_FILES: SeedFile[] = [
  {
    name: "Q4 roadmap.pdf",
    daysAgo: 0.2,
    folder: "fold-q4",
    bytes: () =>
      makePdf("Q4 roadmap", [
        "1. Ship shared folders to all workspaces",
        "2. Cut median upload time by 30%",
        "3. Public links with expiry and revoke",
        "4. Mobile polish: offline queue, share sheet",
        "",
        "Owner: Mira Okafor. Review on Friday.",
      ]),
  },
  { name: "Team offsite.png", daysAgo: 0.6, bytes: () => makeStrataPng(), folder: "fold-photos" },
  { name: "Lisbon sunset.svg", daysAgo: 1.4, bytes: makeSunsetSvg, folder: "fold-photos" },
  { name: "Focus loop.wav", daysAgo: 2.1, bytes: () => makeChordWav() },
  {
    name: "Interview notes.md",
    daysAgo: 3,
    bytes: () =>
      text(
        "# Interview notes\n\n## Themes\n- People lose files in chat threads\n- Links that never expire worry security teams\n- Search should forgive typos\n\n## Next steps\n- Prototype expiring links\n- Test search with 5 users\n",
      ),
  },
  {
    name: "Budget 2026.csv",
    daysAgo: 4.5,
    folder: "fold-q4",
    bytes: () =>
      text(
        "Category,Q1,Q2,Q3,Q4\nInfrastructure,12400,12900,13350,14100\nDesign,8200,8200,9100,9100\nResearch,3100,2800,4200,3900\nTravel,1500,900,2600,1100\n",
      ),
  },
  {
    name: "Release checklist.txt",
    daysAgo: 6,
    bytes: () =>
      text(
        "Release checklist\n\n[x] Changelog drafted\n[x] Screenshots updated\n[ ] Accessibility pass\n[ ] Load test uploads at 50 MB\n[ ] Announce in #launch\n",
      ),
  },
  {
    name: "Brand palette.json",
    daysAgo: 9,
    bytes: () =>
      text(
        JSON.stringify(
          {
            night: "#0d1426",
            mist: "#e6ecf7",
            sky: "#8ec5ff",
            files: { document: "#8b9cff", image: "#ff8a7a", media: "#f5b94a", other: "#4fd1c5" },
          },
          null,
          2,
        ),
      ),
  },
  {
    name: "Project assets.zip",
    daysAgo: 14,
    bytes: () =>
      makeZip([
        { name: "README.txt", text: "Stratus demo assets\n" },
        { name: "credits.txt", text: "Generated in code for the demo.\n" },
      ]),
  },
  {
    name: "Old meeting notes.txt",
    daysAgo: 40,
    trashedDaysAgo: 3,
    bytes: () => text("Notes from the kickoff. Superseded by Interview notes.md.\n"),
  },
]

function seedFiles(store: DemoStore, now: number) {
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString()
  for (const folder of SEED_FOLDERS) {
    store.folders.set(folder.id, {
      id: folder.id,
      ownerId: DEMO_USER.accountId,
      name: folder.name,
      parentId: folder.parentId,
      trashedAt: null,
      createdAt: ago(folder.daysAgo),
      updatedAt: ago(folder.daysAgo),
    })
  }
  SEED_FILES.forEach((seed, i) => {
    const bytes = seed.bytes()
    const id = `seed${String(i + 1).padStart(2, "0")}`
    const createdAt = new Date(now - seed.daysAgo * 86_400_000).toISOString()
    store.blobs.set(id, bytes)
    store.files.set(id, {
      id,
      ownerId: DEMO_USER.accountId,
      ownerName: DEMO_USER.fullName,
      name: seed.name,
      extension: getExtension(seed.name),
      category: getCategory(seed.name),
      size: bytes.length,
      storageId: id,
      folderId: seed.folder ?? null,
      trashedAt: seed.trashedDaysAgo === undefined ? null : ago(seed.trashedDaysAgo),
      createdAt,
      updatedAt: createdAt,
    })
  })
}

const TEAMMATE_FILES: { id: string; name: string; daysAgo: number; bytes: () => Uint8Array }[] = [
  {
    id: "team01",
    name: "Launch plan.pdf",
    daysAgo: 1,
    bytes: () =>
      makePdf("Launch plan", [
        "Week 1: invite 50 design partners",
        "Week 2: public links on by default",
        "Week 3: pricing page and docs",
        "",
        "Questions to Jonas Reyes.",
      ]),
  },
  {
    id: "team02",
    name: "Standup notes.md",
    daysAgo: 2.5,
    bytes: () =>
      text(
        "# Standup\n\n- Mira: folders shipped, trash next\n- Jonas: share dialog copy review\n- Blockers: none\n",
      ),
  },
]

function seedSharing(store: DemoStore, now: number) {
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString()
  store.users.set(DEMO_TEAMMATE.accountId, { ...DEMO_TEAMMATE })
  for (const seed of TEAMMATE_FILES) {
    const bytes = seed.bytes()
    store.blobs.set(seed.id, bytes)
    store.files.set(seed.id, {
      id: seed.id,
      ownerId: DEMO_TEAMMATE.accountId,
      ownerName: DEMO_TEAMMATE.fullName,
      name: seed.name,
      extension: getExtension(seed.name),
      category: getCategory(seed.name),
      size: bytes.length,
      storageId: seed.id,
      folderId: null,
      trashedAt: null,
      createdAt: ago(seed.daysAgo),
      updatedAt: ago(seed.daysAgo),
    })
  }
  const shares: ShareRecord[] = [
    ...TEAMMATE_FILES.map((f, i) => ({
      id: `share-in-${i + 1}`,
      fileId: f.id,
      ownerId: DEMO_TEAMMATE.accountId,
      kind: "user" as const,
      recipientEmail: DEMO_USER.email,
      expiresAt: null,
      createdAt: ago(f.daysAgo - 0.1),
    })),
    {
      id: "share-out-1",
      fileId: "seed01",
      ownerId: DEMO_USER.accountId,
      kind: "user",
      recipientEmail: DEMO_TEAMMATE.email,
      expiresAt: null,
      createdAt: ago(0.1),
    },
    {
      id: "share-link-1",
      fileId: "seed03",
      ownerId: DEMO_USER.accountId,
      kind: "link",
      recipientEmail: null,
      expiresAt: new Date(now + 5 * 86_400_000).toISOString(),
      createdAt: ago(1),
    },
  ]
  for (const share of shares) store.shares.set(share.id, share)
}

/** History that matches the seeded drive, so the dashboard feed isn't empty. */
function seedActivity(store: DemoStore, now: number) {
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString()
  const owner = DEMO_USER.accountId
  let n = 0
  const add = (days: number, entry: Omit<ActivityRecord, "id" | "ownerId" | "createdAt">) =>
    store.activity.push({ ...entry, id: `seed-act-${++n}`, ownerId: owner, createdAt: ago(days) })
  const file = (id: string) => store.files.get(id)!
  const subject = (id: string) => ({
    subjectType: "file" as const,
    subjectId: id,
    subjectName: file(id).name,
    count: 1,
  })

  for (const folder of SEED_FOLDERS) {
    add(folder.daysAgo, {
      action: "folder_create",
      subjectType: "folder",
      subjectId: folder.id,
      subjectName: folder.name,
      count: 1,
      detail: null,
    })
  }
  for (const [id, record] of store.files) {
    if (record.ownerId !== owner) continue
    const days = (now - Date.parse(record.createdAt)) / 86_400_000
    if (days <= 14) add(days, { action: "upload", ...subject(id), detail: null })
  }
  add(4.4, { action: "move", ...subject("seed06"), detail: "Q4 planning" })
  add(2.9, { action: "rename", ...subject("seed05"), detail: "interview-notes-draft.md" })
  add(3, { action: "trash", ...subject("seed10"), detail: null })
  add(1, { action: "link_create", ...subject("seed03"), detail: "7d" })
  add(0.1, { action: "share", ...subject("seed01"), detail: DEMO_TEAMMATE.email })
}

export function createDemoStore(options: { seed?: boolean; now?: number } = {}): DemoStore {
  const store: DemoStore = {
    users: new Map([[DEMO_USER.accountId, { ...DEMO_USER }]]),
    codes: new Map(),
    revokedSessions: new Set(),
    files: new Map(),
    folders: new Map(),
    shares: new Map(),
    activity: [],
    blobs: new Map(),
  }
  if (options.seed !== false) {
    const now = options.now ?? Date.now()
    seedFiles(store, now)
    seedSharing(store, now)
    seedActivity(store, now)
  }
  return store
}

const globalForDemo = globalThis as unknown as { __stratusDemoStore?: DemoStore }

export function getDemoStore(): DemoStore {
  return (globalForDemo.__stratusDemoStore ??= createDemoStore())
}
