import { describe, expect, it } from "vitest"

import type { FolderRecord } from "@/server/adapters/types"
import { FolderTree } from "@/server/services/folder-tree"

const T = "2026-12-16T10:00:00.000Z"
const folder = (
  id: string,
  parentId: string | null,
  trashedAt: string | null = null,
): FolderRecord => ({
  id,
  ownerId: "o",
  name: id.toUpperCase(),
  parentId,
  trashedAt,
  createdAt: T,
  updatedAt: T,
})

// root ─ a ─ b ─ c
//      └ d (trashed) ─ e
const tree = new FolderTree([
  folder("c", "b"),
  folder("a", null),
  folder("b", "a"),
  folder("d", null, T),
  folder("e", "d"),
])

describe("FolderTree", () => {
  it("walks paths, depth and height", () => {
    expect(tree.pathTo("c").map((f) => f.id)).toEqual(["a", "b", "c"])
    expect(tree.depthOf("a")).toBe(1)
    expect(tree.depthOf("c")).toBe(3)
    expect(tree.heightOf("a")).toBe(3)
    expect(tree.locationOf("b")).toBe("My files / A / B")
    expect(tree.locationOf(null)).toBe("My files")
  })

  it("finds descendants and detects cycles", () => {
    expect(
      tree
        .descendantsOf("a")
        .map((f) => f.id)
        .sort(),
    ).toEqual(["b", "c"])
    expect(tree.isSelfOrDescendant("c", "a")).toBe(true)
    expect(tree.isSelfOrDescendant("a", "a")).toBe(true)
    expect(tree.isSelfOrDescendant("a", "c")).toBe(false)
  })

  it("hides everything under a trashed folder", () => {
    expect(tree.isHidden("d")).toBe(true)
    expect(tree.isHidden("e")).toBe(true)
    expect(tree.isHidden("c")).toBe(false)
    expect(tree.flatten().map(({ folder: f, depth }) => `${f.id}${depth}`)).toEqual([
      "a0",
      "b1",
      "c2",
    ])
  })

  it("survives a corrupted loop", () => {
    const loop = new FolderTree([folder("x", "y"), folder("y", "x")])
    expect(loop.pathTo("x").length).toBeLessThanOrEqual(2)
    expect(loop.descendantsOf("x").length).toBeLessThanOrEqual(2)
  })
})
