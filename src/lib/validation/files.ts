import { z } from "zod"

import { MAX_FOLDER_NAME_LENGTH, MAX_NAME_LENGTH } from "@/lib/file-policy"
import { FILE_CATEGORIES } from "@/lib/file-types"
import type { DateFilter, FileSort } from "@/types/domain"

/** Row ids: Appwrite-compatible (36 chars max, no leading special char). */
export const idSchema = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/, "That id isn't valid.")

export const createUploadSchema = z.object({
  name: z.string().min(1, "This file has no name.").max(1024),
  size: z.number().int().positive("This file is empty.").max(Number.MAX_SAFE_INTEGER),
  folderId: idSchema.nullish(),
})

export const completeUploadSchema = z.object({
  intent: z.string().min(1).max(2048),
})

export const renameFileSchema = z.object({
  id: idSchema,
  name: z
    .string()
    .trim()
    .min(1, "Enter a name for the file.")
    .max(MAX_NAME_LENGTH, `Names can be up to ${MAX_NAME_LENGTH} characters.`),
})

export const fileIdInputSchema = z.object({ id: idSchema })

export type CreateUploadInput = z.input<typeof createUploadSchema>
export type RenameFileInput = z.input<typeof renameFileSchema>

export const FILE_SORTS = [
  "date-desc",
  "date-asc",
  "name-asc",
  "name-desc",
  "size-desc",
  "size-asc",
] as const satisfies readonly FileSort[]

export const DATE_FILTERS = ["any", "7d", "30d", "365d"] as const satisfies readonly DateFilter[]

/** Read a sort from a URL param, falling back to newest first. */
export function parseSort(value: unknown, fallback: FileSort = "date-desc"): FileSort {
  return FILE_SORTS.includes(value as FileSort) ? (value as FileSort) : fallback
}

export function parseDateFilter(value: unknown): DateFilter {
  return DATE_FILTERS.includes(value as DateFilter) ? (value as DateFilter) : "any"
}

export const folderNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name for the folder.")
  .max(MAX_FOLDER_NAME_LENGTH, `Folder names can be up to ${MAX_FOLDER_NAME_LENGTH} characters.`)
  .refine((v) => !/[\\/<>:"|?*]/.test(v), "Names can't contain \\ / < > : \" | ? or *.")

export const createFolderSchema = z.object({
  name: folderNameSchema,
  parentId: idSchema.nullable(),
})

export const renameFolderSchema = z.object({ id: idSchema, name: folderNameSchema })

export const moveFilesSchema = z.object({
  ids: z.array(idSchema).min(1).max(100),
  folderId: idSchema.nullable(),
})

export const moveFolderSchema = z.object({ id: idSchema, parentId: idSchema.nullable() })

export const searchSchema = z.object({
  query: z.string().trim().max(100, "Search for up to 100 characters."),
  category: z.enum(FILE_CATEGORIES).optional(),
  since: z.enum(DATE_FILTERS).optional(),
  sort: z.enum(FILE_SORTS).optional(),
  limit: z.number().int().min(1).max(100).optional(),
})

export type CreateFolderInput = z.input<typeof createFolderSchema>
export type SearchInput = z.input<typeof searchSchema>
