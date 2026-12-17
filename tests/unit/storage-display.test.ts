import { describe, expect, it } from "vitest"

import { CHART_ORDER, FILE_CATEGORIES } from "@/lib/file-types"
import { percentOf, storageLevel, usedRatio } from "@/lib/storage-display"

const GB = 1024 ** 3

describe("percentOf", () => {
  it("never rounds a non-zero amount down to 0% or up to 100%", () => {
    expect(percentOf(0, GB)).toBe("0%")
    expect(percentOf(1, GB)).toBe("<1%")
    expect(percentOf(0.004 * GB, GB)).toBe("<1%")
    expect(percentOf(0.016 * GB, GB)).toBe("2%")
    expect(percentOf(0.996 * GB, GB)).toBe("99%")
    expect(percentOf(GB, GB)).toBe("100%")
    expect(percentOf(2 * GB, GB)).toBe("100%")
  })

  it("treats an empty whole as 0%", () => {
    expect(percentOf(10, 0)).toBe("0%")
  })
})

describe("storageLevel", () => {
  it.each([
    [0, "ok"],
    [0.79, "ok"],
    [0.8, "low"],
    [0.949, "low"],
    [0.95, "almost-full"],
    [1, "full"],
    [1.2, "full"],
  ] as const)("%s of the quota is %s", (ratio, level) => {
    expect(storageLevel(ratio * GB, GB)).toBe(level)
  })

  it("clamps the ratio", () => {
    expect(usedRatio(3 * GB, GB)).toBe(1)
    expect(usedRatio(-1, GB)).toBe(0)
    expect(usedRatio(5, 0)).toBe(0)
  })
})

describe("chart order", () => {
  it("covers every category once and keeps image and media apart", () => {
    expect([...CHART_ORDER].sort()).toEqual([...FILE_CATEGORIES].sort())
    const gap = Math.abs(CHART_ORDER.indexOf("image") - CHART_ORDER.indexOf("media"))
    expect(gap).toBeGreaterThan(1)
  })
})
