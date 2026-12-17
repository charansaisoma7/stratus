import { describe, expect, it } from "vitest"

import {
  MAX_NAME_LENGTH,
  buildRenamedFilename,
  checkUpload,
  contentTypeFor,
  isAllowedExtension,
  needsSandbox,
  sanitizeFilename,
  splitFilename,
} from "@/lib/file-policy"

const MB = 1024 ** 2

describe("sanitizeFilename", () => {
  it("drops directory parts from either separator", () => {
    expect(sanitizeFilename("../../etc/passwd.txt")).toBe("passwd.txt")
    expect(sanitizeFilename("C:\\Users\\me\\report.pdf")).toBe("report.pdf")
  })

  it("removes control and reserved characters and collapses whitespace", () => {
    expect(sanitizeFilename('bad\u0000name\u200b<>:"|?*.png')).toBe("badname.png")
    expect(sanitizeFilename("  lots   of\tspace .md ")).toBe("lots of space .md")
  })

  it("trims leading and trailing dots so names can't hide or escape", () => {
    expect(sanitizeFilename("...hidden.txt")).toBe("hidden.txt")
    expect(sanitizeFilename("trailing.txt...")).toBe("trailing.txt")
    expect(sanitizeFilename("..")).toBe("")
  })

  it("caps long names but keeps the extension", () => {
    const name = sanitizeFilename(`${"a".repeat(400)}.pdf`)
    expect(name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH)
    expect(name.endsWith(".pdf")).toBe(true)
  })

  it("normalizes to NFC", () => {
    expect(sanitizeFilename("cafe\u0301.txt")).toBe("caf\u00e9.txt")
  })
})

describe("buildRenamedFilename", () => {
  it("keeps the original extension", () => {
    expect(buildRenamedFilename("Summary", "notes.md")).toBe("Summary.md")
  })

  it("doesn't double an extension the user typed", () => {
    expect(buildRenamedFilename("Summary.MD", "notes.md")).toBe("Summary.md")
  })

  it("can't change the file type", () => {
    expect(buildRenamedFilename("evil.html", "notes.md")).toBe("evil.html.md")
  })

  it("returns empty when nothing usable is left", () => {
    expect(buildRenamedFilename("  ../ ", "notes.md")).toBe("")
  })
})

describe("checkUpload", () => {
  it("accepts allowed files and returns the sanitized name", () => {
    expect(checkUpload({ name: "a/b/Photo.JPG", size: 10 }, MB)).toEqual({
      ok: true,
      name: "Photo.JPG",
    })
  })

  it("rejects disallowed or missing extensions", () => {
    expect(checkUpload({ name: "run.exe", size: 10 }, MB)).toMatchObject({ ok: false })
    expect(checkUpload({ name: "page.html", size: 10 }, MB)).toMatchObject({ ok: false })
    expect(checkUpload({ name: "README", size: 10 }, MB)).toMatchObject({
      ok: false,
      reason: "Files without an extension can't be uploaded.",
    })
  })

  it("rejects empty and oversized files", () => {
    expect(checkUpload({ name: "a.txt", size: 0 }, MB)).toMatchObject({ ok: false })
    expect(checkUpload({ name: "a.txt", size: MB + 1 }, MB)).toMatchObject({
      ok: false,
      reason: "Files can be up to 1 MB.",
    })
    expect(checkUpload({ name: "a.txt", size: MB }, MB)).toMatchObject({ ok: true })
  })
})

describe("content types", () => {
  it("derives Content-Type from the extension, never from the client", () => {
    expect(contentTypeFor("x.pdf")).toBe("application/pdf")
    expect(contentTypeFor("x.PNG")).toBe("image/png")
    expect(contentTypeFor("x.unknown")).toBe("application/octet-stream")
  })

  it("knows which types need a sandbox", () => {
    expect(needsSandbox("logo.svg")).toBe(true)
    expect(needsSandbox("photo.png")).toBe(false)
  })

  it("matches extensions case-insensitively", () => {
    expect(isAllowedExtension("MP4")).toBe(true)
    expect(isAllowedExtension("php")).toBe(false)
  })

  it("splits names into base and extension", () => {
    expect(splitFilename("archive.tar.gz")).toEqual({ base: "archive.tar", ext: "gz" })
    expect(splitFilename("Makefile")).toEqual({ base: "Makefile", ext: "" })
  })
})
