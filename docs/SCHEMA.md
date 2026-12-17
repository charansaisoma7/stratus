# Appwrite schema

Stratus stores metadata in one Appwrite database (TablesDB, Appwrite 1.8+) and
file bytes in one storage bucket. The schema is defined once in
[`scripts/appwrite-schema.ts`](../scripts/appwrite-schema.ts) and applied by
[`scripts/setup_appwrite.ts`](../scripts/setup_appwrite.ts):

```bash
npm run setup:appwrite -- --dry-run   # show what would change
npm run setup:appwrite                # create anything missing
```

The script is idempotent. It creates the database, tables, columns, indexes
and bucket when they're missing, re-applies bucket settings, and never deletes
data. Ids come from `APPWRITE_*` variables (defaults in `.env.example`).

The API key needs these scopes: `databases.read/write`, `tables.read/write`,
`columns.read/write`, `indexes.read/write`, `rows.read/write`,
`buckets.read/write`, `files.read/write`, `users.read/write`, `sessions.write`.

## Access model

- Every table has **row security on and no table-level permissions**. The
  Next.js server talks to Appwrite with the API key, and every query is scoped
  by `ownerId` in the service layer, which also checks ownership before any
  mutation.
- Rows still carry owner permissions (`read`, `update`, `delete` for
  `user:<accountId>`), so the data stays private even if a client ever talks to
  Appwrite directly.
- The bucket grants `create` to signed-in users only. The browser uploads
  straight to the bucket with a 15-minute JWT minted for that user, so large
  files never pass through a serverless function. Each uploaded file gets
  owner-only permissions. The API key never reaches the browser.

## Tables

### `users`

One profile per Appwrite account.

| Column      | Type          | Notes                        |
| ----------- | ------------- | ---------------------------- |
| `accountId` | varchar(36)   | Appwrite account id. Unique. |
| `email`     | varchar(254)  | Lowercased. Unique.          |
| `fullName`  | varchar(120)  |                              |
| `avatarUrl` | varchar(2048) | Optional.                    |

Indexes: `accountId_unique`, `email_unique`.

### `files`

Metadata for each stored file. The row id equals the bucket file id.

| Column      | Type         | Notes                                       |
| ----------- | ------------ | ------------------------------------------- |
| `ownerId`   | varchar(36)  | Account id of the owner.                    |
| `ownerName` | varchar(120) | Denormalized for shared views.              |
| `name`      | varchar(255) | Sanitized display name, extension included. |
| `extension` | varchar(16)  | Lowercase, from the allow-list.             |
| `category`  | enum         | `document`, `image`, `media`, `other`.      |
| `size`      | bigint       | Bytes, as reported by storage after upload. |
| `storageId` | varchar(36)  | Bucket file id.                             |
| `folderId`  | varchar(36)  | Null at the root.                           |
| `trashedAt` | datetime     | Null unless in trash.                       |

Indexes: `owner_created` (ownerId, $createdAt desc), `owner_category`,
`owner_folder`, `owner_trashed`, `owner_name`, `owner_size`, and the fulltext
`name_search`.

### `folders`

| Column      | Type         | Notes                 |
| ----------- | ------------ | --------------------- |
| `ownerId`   | varchar(36)  |                       |
| `name`      | varchar(120) |                       |
| `parentId`  | varchar(36)  | Null at the root.     |
| `trashedAt` | datetime     | Null unless in trash. |

Indexes: `owner_parent`, `owner_trashed`.

### `shares`

Direct shares with another user, and public links.

| Column           | Type         | Notes                                   |
| ---------------- | ------------ | --------------------------------------- |
| `fileId`         | varchar(36)  |                                         |
| `ownerId`        | varchar(36)  | Who shared it.                          |
| `kind`           | enum         | `user` or `link`.                       |
| `recipientEmail` | varchar(254) | Lowercased, for `user` shares.          |
| `expiresAt`      | datetime     | Required for links (1 hour to 30 days). |

Indexes: `file`, `owner`, `recipient_email`.

People are matched by email, which sign-in has verified, so a file can be
shared before the recipient has an account. Revoking deletes the row.

A public link is `/s/<shareId>.<signature>`, where the signature is
HMAC-SHA256 of the share id under `STRATUS_SIGNING_SECRET`. Nothing secret is
stored: a database leak can't produce working links, the owner can copy the
link again at any time, and forged tokens are rejected before any lookup.
Rotating the secret invalidates every link at once.

### `activity`

Append-only history behind the dashboard's activity feed. Each row is written
by the server after a successful change and is readable only by its owner.
Rows older than 90 days are deleted by the daily cron.

| Column        | Type         | Notes                                                                                                                           |
| ------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `ownerId`     | varchar(36)  | The user who acted.                                                                                                             |
| `action`      | enum         | upload, rename, move, trash, restore, delete, empty_trash, folder_create, share, unshare, link_create, link_update, link_revoke |
| `subjectType` | enum         | `file`, `folder` or `trash`.                                                                                                    |
| `subjectId`   | varchar(36)  | Null when one action covered several items.                                                                                     |
| `subjectName` | varchar(255) | Name at the time, so the feed still reads after a rename or delete.                                                             |
| `count`       | bigint       | Items covered (moving 3 files, emptying the trash).                                                                             |
| `detail`      | varchar(255) | Old name, destination folder, recipient email or link expiry. Recipient emails stay in the sharer's own history.                |

Index: `owner_created` (ownerId, $createdAt desc). Permissions:
`read(user:<ownerId>)`.

Files shared **with** you appear in the feed too, read from `shares` at
request time rather than copied into your history.

## Bucket `files`

| Setting            | Value                                      |
| ------------------ | ------------------------------------------ |
| Permissions        | `create("users")`; file security on        |
| Maximum file size  | `MAX_UPLOAD_BYTES` (50 MB by default)      |
| Allowed extensions | The allow-list in `src/lib/file-policy.ts` |
| Encryption         | On (Appwrite encrypts files under 20 MB)   |
| Antivirus          | On where the Appwrite instance supports it |

## Upload flow and quota

1. The browser calls `createUploadAction` with the file's name and size. The
   server sanitizes the name, checks the extension allow-list, the size limit
   and the user's remaining quota, then returns an upload target and a signed,
   30-minute upload intent.
2. The browser sends the bytes: straight to the bucket with the user's JWT
   (Appwrite), or to `PUT /api/upload` (demo mode).
3. The browser calls `completeUploadAction` with the intent. The server checks
   the stored object exists, belongs to the user and matches the declared size,
   re-checks quota, then creates the `files` row. Anything that fails these
   checks is deleted.

Quota counts every file the user owns, trash included. A bucket object with no
matching `files` row (an abandoned upload) doesn't count toward quota; a
scheduled cleanup for those is on the roadmap.
