/**
 * Single source of truth for the Appwrite schema. `setup_appwrite.ts` applies
 * it; docs/SCHEMA.md documents it. Ids default to the values in .env.example.
 */

// Type-only imports inside, so this resolves under tsx without path aliases.
import { ACTIVITY_ACTIONS } from "../src/server/adapters/types"

export type ColumnSpec =
  | { key: string; type: "varchar"; size: number; required?: boolean }
  | { key: string; type: "text"; required?: boolean }
  | { key: string; type: "bigint"; required?: boolean; min?: number }
  | { key: string; type: "datetime"; required?: boolean }
  | { key: string; type: "enum"; elements: string[]; required?: boolean }

export type IndexSpec = {
  key: string
  type: "key" | "unique" | "fulltext"
  columns: string[]
  orders?: ("asc" | "desc")[]
}

export type TableSpec = {
  id: string
  name: string
  columns: ColumnSpec[]
  indexes: IndexSpec[]
}

const ID = 36 // Appwrite id length

export const FILE_CATEGORY_ELEMENTS = ["document", "image", "media", "other"]

export function buildSchema(ids: {
  users: string
  files: string
  folders: string
  shares: string
  activity: string
}): TableSpec[] {
  return [
    {
      id: ids.users,
      name: "Users",
      columns: [
        { key: "accountId", type: "varchar", size: ID, required: true },
        { key: "email", type: "varchar", size: 254, required: true },
        { key: "fullName", type: "varchar", size: 120, required: true },
        { key: "avatarUrl", type: "varchar", size: 2048 },
      ],
      indexes: [
        { key: "accountId_unique", type: "unique", columns: ["accountId"] },
        { key: "email_unique", type: "unique", columns: ["email"] },
      ],
    },
    {
      id: ids.files,
      name: "Files",
      columns: [
        { key: "ownerId", type: "varchar", size: ID, required: true },
        { key: "ownerName", type: "varchar", size: 120, required: true },
        { key: "name", type: "varchar", size: 255, required: true },
        { key: "extension", type: "varchar", size: 16, required: true },
        { key: "category", type: "enum", elements: FILE_CATEGORY_ELEMENTS, required: true },
        { key: "size", type: "bigint", required: true, min: 0 },
        { key: "storageId", type: "varchar", size: ID, required: true },
        { key: "folderId", type: "varchar", size: ID },
        { key: "trashedAt", type: "datetime" },
      ],
      indexes: [
        {
          key: "owner_created",
          type: "key",
          columns: ["ownerId", "$createdAt"],
          orders: ["asc", "desc"],
        },
        { key: "owner_category", type: "key", columns: ["ownerId", "category"] },
        { key: "owner_folder", type: "key", columns: ["ownerId", "folderId"] },
        { key: "owner_trashed", type: "key", columns: ["ownerId", "trashedAt"] },
        { key: "trashed", type: "key", columns: ["trashedAt"] },
        { key: "owner_name", type: "key", columns: ["ownerId", "name"] },
        { key: "owner_size", type: "key", columns: ["ownerId", "size"] },
        { key: "name_search", type: "fulltext", columns: ["name"] },
      ],
    },
    {
      id: ids.folders,
      name: "Folders",
      columns: [
        { key: "ownerId", type: "varchar", size: ID, required: true },
        { key: "name", type: "varchar", size: 120, required: true },
        { key: "parentId", type: "varchar", size: ID },
        { key: "trashedAt", type: "datetime" },
      ],
      indexes: [
        { key: "owner_parent", type: "key", columns: ["ownerId", "parentId"] },
        { key: "owner_trashed", type: "key", columns: ["ownerId", "trashedAt"] },
        { key: "trashed", type: "key", columns: ["trashedAt"] },
      ],
    },
    {
      id: ids.shares,
      name: "Shares",
      columns: [
        { key: "fileId", type: "varchar", size: ID, required: true },
        { key: "ownerId", type: "varchar", size: ID, required: true },
        { key: "kind", type: "enum", elements: ["user", "link"], required: true },
        { key: "recipientEmail", type: "varchar", size: 254 },
        { key: "expiresAt", type: "datetime" },
      ],
      indexes: [
        { key: "file", type: "key", columns: ["fileId"] },
        { key: "owner", type: "key", columns: ["ownerId"] },
        { key: "recipient_email", type: "key", columns: ["recipientEmail"] },
      ],
    },
    {
      id: ids.activity,
      name: "Activity",
      columns: [
        { key: "ownerId", type: "varchar", size: ID, required: true },
        {
          key: "action",
          type: "enum",
          required: true,
          elements: [...ACTIVITY_ACTIONS],
        },
        { key: "subjectType", type: "enum", elements: ["file", "folder", "trash"], required: true },
        { key: "subjectId", type: "varchar", size: ID },
        { key: "subjectName", type: "varchar", size: 255, required: true },
        { key: "count", type: "bigint", required: true, min: 1 },
        { key: "detail", type: "varchar", size: 255 },
      ],
      indexes: [
        {
          key: "owner_created",
          type: "key",
          columns: ["ownerId", "$createdAt"],
          orders: ["asc", "desc"],
        },
      ],
    },
  ]
}
