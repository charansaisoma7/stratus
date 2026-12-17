/**
 * Idempotent Appwrite setup: database, tables, columns, indexes and the
 * storage bucket. Safe to run repeatedly: it creates what's missing, brings
 * bucket settings in line, and never deletes data.
 *
 *   npm run setup:appwrite             apply
 *   npm run setup:appwrite -- --dry-run show what would change
 *
 * Reads APPWRITE_* from the environment, or from .env.local / .env.
 */
import { existsSync } from "node:fs"

import {
  AppwriteException,
  Client,
  Compression,
  Permission,
  Role,
  Storage,
  TablesDB,
  TablesDBIndexType,
  type OrderBy,
} from "node-appwrite"

import { ALLOWED_EXTENSIONS } from "../src/lib/file-policy"
import { buildSchema, type ColumnSpec, type IndexSpec, type TableSpec } from "./appwrite-schema"

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file)
}

const DRY_RUN = process.argv.includes("--dry-run")

function required(name: string) {
  const value = process.env[name]
  if (!value) {
    console.error(`Missing ${name}. Set it in .env.local (see .env.example).`)
    process.exit(1)
  }
  return value
}

const config = {
  endpoint: required("APPWRITE_ENDPOINT"),
  projectId: required("APPWRITE_PROJECT_ID"),
  apiKey: required("APPWRITE_API_KEY"),
  databaseId: process.env.APPWRITE_DATABASE_ID || "stratus",
  bucketId: process.env.APPWRITE_BUCKET_ID || "files",
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES || 50 * 1024 ** 2),
  tables: {
    users: process.env.APPWRITE_USERS_TABLE_ID || "users",
    files: process.env.APPWRITE_FILES_TABLE_ID || "files",
    folders: process.env.APPWRITE_FOLDERS_TABLE_ID || "folders",
    shares: process.env.APPWRITE_SHARES_TABLE_ID || "shares",
    activity: process.env.APPWRITE_ACTIVITY_TABLE_ID || "activity",
  },
}

const client = new Client()
  .setEndpoint(config.endpoint)
  .setProject(config.projectId)
  .setKey(config.apiKey)
const tablesDB = new TablesDB(client)
const storage = new Storage(client)

const log = (symbol: string, message: string) => console.log(`${symbol} ${message}`)
const isCode = (error: unknown, code: number) =>
  error instanceof AppwriteException && error.code === code

async function exists(probe: () => Promise<unknown>) {
  try {
    await probe()
    return true
  } catch (error) {
    if (isCode(error, 404)) return false
    throw error
  }
}

async function ensureDatabase() {
  const databaseId = config.databaseId
  if (await exists(() => tablesDB.get({ databaseId }))) {
    log("=", `database ${databaseId}`)
    return
  }
  log("+", `database ${databaseId}`)
  if (!DRY_RUN) await tablesDB.create({ databaseId, name: "Stratus" })
}

async function createColumn(tableId: string, column: ColumnSpec) {
  const base = {
    databaseId: config.databaseId,
    tableId,
    key: column.key,
    required: !!column.required,
  }
  switch (column.type) {
    case "varchar":
      try {
        return await tablesDB.createVarcharColumn({ ...base, size: column.size })
      } catch (error) {
        // Appwrite < 1.9 has no varchar route; string columns behave the same here.
        if (!isCode(error, 404)) throw error
        return await tablesDB.createStringColumn({ ...base, size: column.size })
      }
    case "text":
      return tablesDB.createTextColumn(base)
    case "bigint":
      return tablesDB.createBigIntColumn({ ...base, min: column.min })
    case "datetime":
      return tablesDB.createDatetimeColumn(base)
    case "enum":
      return tablesDB.createEnumColumn({ ...base, elements: column.elements })
  }
}

const INDEX_TYPES: Record<IndexSpec["type"], TablesDBIndexType> = {
  key: TablesDBIndexType.Key,
  unique: TablesDBIndexType.Unique,
  fulltext: TablesDBIndexType.Fulltext,
}

/** Columns are created asynchronously; indexes need them to be available. */
async function waitForColumns(tableId: string, keys: string[]) {
  if (DRY_RUN || keys.length === 0) return
  for (let attempt = 0; attempt < 60; attempt++) {
    const { columns } = await tablesDB.listColumns({ databaseId: config.databaseId, tableId })
    const pending = columns.filter(
      (c) =>
        keys.includes((c as { key: string }).key) &&
        (c as { status: string }).status !== "available",
    )
    const failed = pending.find((c) =>
      ["failed", "stuck"].includes((c as { status: string }).status),
    )
    if (failed)
      throw new Error(`Column ${(failed as { key: string }).key} on ${tableId} failed to build.`)
    if (pending.length === 0) return
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error(`Timed out waiting for columns on ${tableId}.`)
}

async function ensureTable(table: TableSpec) {
  const databaseId = config.databaseId
  const tableId = table.id
  const present = await exists(() => tablesDB.getTable({ databaseId, tableId }))

  if (present) {
    log("=", `table ${tableId}`)
  } else {
    log("+", `table ${tableId}`)
    if (!DRY_RUN) {
      // No table-level permissions: rows carry their own (row security).
      // The server reads and writes with the API key.
      await tablesDB.createTable({
        databaseId,
        tableId,
        name: table.name,
        permissions: [],
        rowSecurity: true,
      })
    }
  }

  const existingColumns = present
    ? new Set(
        (await tablesDB.listColumns({ databaseId, tableId })).columns.map(
          (c) => (c as { key: string }).key,
        ),
      )
    : new Set<string>()
  const created: string[] = []
  for (const column of table.columns) {
    if (existingColumns.has(column.key)) continue
    log("+", `  column ${tableId}.${column.key} (${column.type})`)
    if (!DRY_RUN) await createColumn(tableId, column)
    created.push(column.key)
  }
  await waitForColumns(tableId, created)

  const existingIndexes = present
    ? new Set((await tablesDB.listIndexes({ databaseId, tableId })).indexes.map((i) => i.key))
    : new Set<string>()
  for (const index of table.indexes) {
    if (existingIndexes.has(index.key)) continue
    log("+", `  index ${tableId}.${index.key} (${index.type}: ${index.columns.join(", ")})`)
    if (!DRY_RUN) {
      await tablesDB.createIndex({
        databaseId,
        tableId,
        key: index.key,
        type: INDEX_TYPES[index.type],
        columns: index.columns,
        orders: index.orders as OrderBy[] | undefined,
      })
    }
  }
}

async function ensureBucket() {
  const bucketId = config.bucketId
  const settings = {
    bucketId,
    name: "Stratus files",
    // Signed-in users may create files (direct browser uploads with a
    // short-lived JWT); each file then carries owner-only permissions.
    permissions: [Permission.create(Role.users())],
    fileSecurity: true,
    enabled: true,
    maximumFileSize: config.maxUploadBytes,
    allowedFileExtensions: ALLOWED_EXTENSIONS,
    compression: Compression.None,
    encryption: true,
    antivirus: true,
  }
  if (await exists(() => storage.getBucket({ bucketId }))) {
    log("~", `bucket ${bucketId} (settings synced)`)
    if (!DRY_RUN) await storage.updateBucket(settings)
    return
  }
  log("+", `bucket ${bucketId}`)
  if (!DRY_RUN) await storage.createBucket(settings)
}

async function main() {
  console.log(
    `${DRY_RUN ? "Planning" : "Applying"} Stratus schema on ${config.endpoint} (project ${config.projectId})\n`,
  )
  await ensureDatabase()
  for (const table of buildSchema(config.tables)) await ensureTable(table)
  await ensureBucket()
  console.log(`\n${DRY_RUN ? "Dry run complete. Nothing was changed." : "Appwrite is ready."}`)
}

main().catch((error) => {
  if (error instanceof AppwriteException) {
    console.error(`\nAppwrite error ${error.code}: ${error.message}`)
    if (error.code === 401)
      console.error("Check that APPWRITE_API_KEY has databases, tables, storage and users scopes.")
  } else {
    console.error(error)
  }
  process.exit(1)
})
