import { describe, expect, it } from "vitest"

import {
  formatBytes,
  getCategory,
  getExtension,
  getPreviewKind,
  isCategorySlug,
} from "@/lib/file-types"

describe("getExtension", () => {
  it.each([
    ["report.PDF", "pdf"],
    ["archive.tar.gz", "gz"],
    [".env", ""],
    ["README", ""],
    ["trailing.", ""],
  ])("%s -> %j", (name, ext) => {
    expect(getExtension(name)).toBe(ext)
  })
})

describe("getCategory", () => {
  it.each([
    ["Q4 roadmap.pdf", "document"],
    ["data.csv", "document"],
    ["photo.HEIC", "image"],
    ["clip.mov", "media"],
    ["song.flac", "media"],
    ["backup.zip", "other"],
    ["unknown.xyz", "other"],
    ["noext", "other"],
  ])("%s -> %s", (name, category) => {
    expect(getCategory(name)).toBe(category)
  })
})

describe("getPreviewKind", () => {
  it.each([
    ["a.png", "image"],
    ["a.heic", "none"],
    ["a.pdf", "pdf"],
    ["a.webm", "video"],
    ["a.mp3", "audio"],
    ["a.md", "text"],
    ["a.docx", "none"],
  ])("%s -> %s", (name, kind) => {
    expect(getPreviewKind(name)).toBe(kind)
  })
})

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [-5, "0 B"],
    [512, "512 B"],
    [1024, "1 KB"],
    [1536, "1.5 KB"],
    [5 * 1024 ** 2, "5 MB"],
    [2 * 1024 ** 3, "2 GB"],
    [3 * 1024 ** 5, "3072 TB"],
  ])("%d -> %s", (bytes, label) => {
    expect(formatBytes(bytes)).toBe(label)
  })
})

describe("isCategorySlug", () => {
  it("accepts route slugs only", () => {
    expect(isCategorySlug("documents")).toBe(true)
    expect(isCategorySlug("document")).toBe(false)
    expect(isCategorySlug("toString")).toBe(false)
  })
})
