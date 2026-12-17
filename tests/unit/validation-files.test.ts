import { describe, expect, it } from "vitest"

import {
  completeUploadSchema,
  createFolderSchema,
  createUploadSchema,
  idSchema,
  moveFilesSchema,
  parseDateFilter,
  parseSort,
  renameFileSchema,
  searchSchema,
} from "@/lib/validation/files"

describe("file schemas", () => {
  it("accepts Appwrite-style ids and rejects path tricks", () => {
    expect(idSchema.safeParse("a1b2c3d4e5f6a7b8c9d0").success).toBe(true)
    expect(idSchema.safeParse("seed01").success).toBe(true)
    expect(idSchema.safeParse("../etc").success).toBe(false)
    expect(idSchema.safeParse("a/b").success).toBe(false)
    expect(idSchema.safeParse("x".repeat(37)).success).toBe(false)
  })

  it("validates upload requests", () => {
    expect(createUploadSchema.safeParse({ name: "a.png", size: 10 }).success).toBe(true)
    expect(createUploadSchema.safeParse({ name: "a.png", size: 10, folderId: null }).success).toBe(
      true,
    )
    expect(createUploadSchema.safeParse({ name: "", size: 10 }).success).toBe(false)
    expect(createUploadSchema.safeParse({ name: "a.png", size: 0 }).success).toBe(false)
    expect(createUploadSchema.safeParse({ name: "a.png", size: 1.5 }).success).toBe(false)
  })

  it("requires a non-empty intent of bounded length", () => {
    expect(completeUploadSchema.safeParse({ intent: "" }).success).toBe(false)
    expect(completeUploadSchema.safeParse({ intent: "x".repeat(4000) }).success).toBe(false)
  })

  it("trims rename input and rejects blanks", () => {
    expect(renameFileSchema.parse({ id: "seed01", name: "  Plan  " }).name).toBe("Plan")
    expect(renameFileSchema.safeParse({ id: "seed01", name: "   " }).success).toBe(false)
  })
})

describe("folder and search schemas", () => {
  it("parses sort and date params with safe fallbacks", () => {
    expect(parseSort("name-asc")).toBe("name-asc")
    expect(parseSort("drop table")).toBe("date-desc")
    expect(parseSort(undefined, "name-asc")).toBe("name-asc")
    expect(parseDateFilter("30d")).toBe("30d")
    expect(parseDateFilter(["7d"])).toBe("any")
  })

  it("validates folder input", () => {
    expect(createFolderSchema.safeParse({ name: "Taxes", parentId: null }).success).toBe(true)
    expect(createFolderSchema.safeParse({ name: "   ", parentId: null }).success).toBe(false)
    expect(createFolderSchema.safeParse({ name: "x".repeat(121), parentId: null }).success).toBe(
      false,
    )
    expect(moveFilesSchema.safeParse({ ids: [], folderId: null }).success).toBe(false)
    expect(moveFilesSchema.safeParse({ ids: ["a"], folderId: "../x" }).success).toBe(false)
  })

  it("caps search input", () => {
    expect(searchSchema.safeParse({ query: "report" }).success).toBe(true)
    expect(searchSchema.safeParse({ query: "x".repeat(101) }).success).toBe(false)
    expect(searchSchema.safeParse({ query: "a", category: "spreadsheet" }).success).toBe(false)
  })
})
