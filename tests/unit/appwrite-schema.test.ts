import { describe, expect, it } from "vitest"

import { FILE_CATEGORIES } from "@/lib/file-types"
import { ACTIVITY_ACTIONS } from "@/server/adapters/types"

import { FILE_CATEGORY_ELEMENTS, buildSchema } from "../../scripts/appwrite-schema"

const schema = buildSchema({
  users: "users",
  files: "files",
  folders: "folders",
  shares: "shares",
  activity: "activity",
})

describe("appwrite schema", () => {
  it("defines every table the app uses", () => {
    expect(schema.map((t) => t.id)).toEqual(["users", "files", "folders", "shares", "activity"])
  })

  it("only indexes columns that exist", () => {
    for (const table of schema) {
      const keys = new Set(table.columns.map((c) => c.key))
      for (const index of table.indexes) {
        for (const column of index.columns) {
          expect(
            keys.has(column) || column.startsWith("$"),
            `${table.id}.${index.key}: ${column}`,
          ).toBe(true)
        }
        if (index.orders) expect(index.orders.length).toBe(index.columns.length)
      }
    }
  })

  it("has unique column and index keys per table", () => {
    for (const table of schema) {
      const columns = table.columns.map((c) => c.key)
      const indexes = table.indexes.map((i) => i.key)
      expect(new Set(columns).size).toBe(columns.length)
      expect(new Set(indexes).size).toBe(indexes.length)
    }
  })

  it("keeps the category enum in step with the app", () => {
    expect(FILE_CATEGORY_ELEMENTS).toEqual([...FILE_CATEGORIES])
  })

  it("stores every field a file record needs", () => {
    const files = schema.find((t) => t.id === "files")!
    expect(files.columns.map((c) => c.key).sort()).toEqual(
      [
        "category",
        "extension",
        "folderId",
        "name",
        "ownerId",
        "ownerName",
        "size",
        "storageId",
        "trashedAt",
      ].sort(),
    )
  })

  it("stores every activity action the services record", () => {
    const activity = schema.find((t) => t.id === "activity")!
    const action = activity.columns.find((c) => c.key === "action")
    expect(action && "elements" in action ? action.elements : []).toEqual([...ACTIVITY_ACTIONS])
    expect(activity.columns.map((c) => c.key)).toEqual(
      expect.arrayContaining([
        "ownerId",
        "subjectType",
        "subjectId",
        "subjectName",
        "count",
        "detail",
      ]),
    )
  })
})
