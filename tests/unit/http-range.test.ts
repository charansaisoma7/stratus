import { describe, expect, it } from "vitest"

import { contentDisposition, parseRange } from "@/server/http-range"

describe("parseRange", () => {
  it("returns undefined when there's no usable range", () => {
    expect(parseRange(null, 100)).toBeUndefined()
    expect(parseRange("bytes=-", 100)).toBeUndefined()
    expect(parseRange("items=0-5", 100)).toBeUndefined()
    expect(parseRange("bytes=0-1,4-5", 100)).toBeUndefined()
  })

  it("resolves closed, open-ended and suffix ranges", () => {
    expect(parseRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 })
    expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 })
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 })
    expect(parseRange("bytes=-500", 100)).toEqual({ start: 0, end: 99 })
  })

  it("clamps the end to the object size", () => {
    expect(parseRange("bytes=50-1000", 100)).toEqual({ start: 50, end: 99 })
  })

  it("flags unsatisfiable ranges", () => {
    expect(parseRange("bytes=100-", 100)).toBe("unsatisfiable")
    expect(parseRange("bytes=9-3", 100)).toBe("unsatisfiable")
    expect(parseRange("bytes=-0", 100)).toBe("unsatisfiable")
    expect(parseRange("bytes=0-0", 0)).toBe("unsatisfiable")
  })
})

describe("contentDisposition", () => {
  it("adds an ASCII fallback and an encoded UTF-8 name", () => {
    expect(contentDisposition("attachment", 'Résumé "final".pdf')).toBe(
      `attachment; filename="R_sum_ _final_.pdf"; filename*=UTF-8''R%C3%A9sum%C3%A9%20%22final%22.pdf`,
    )
  })
})
