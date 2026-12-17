import { describe, expect, it } from "vitest"

import {
  emailSchema,
  fullNameSchema,
  otpSchema,
  requestCodeSchema,
  safeRedirectPath,
  tokenIdSchema,
  verifyCodeSchema,
} from "@/lib/validation/auth"

describe("emailSchema", () => {
  it("trims and lowercases", () => {
    expect(emailSchema.parse("  Mira.Okafor@Example.COM ")).toBe("mira.okafor@example.com")
  })

  it.each(["", "not-an-email", "a@", "@b.com", `${"a".repeat(250)}@example.com`])(
    "rejects %j",
    (value) => {
      expect(emailSchema.safeParse(value).success).toBe(false)
    },
  )
})

describe("fullNameSchema", () => {
  it("collapses whitespace and strips control characters", () => {
    expect(fullNameSchema.parse("  Mira \u0007  Okafor\n")).toBe("Mira Okafor")
  })

  it("enforces length bounds", () => {
    expect(fullNameSchema.safeParse("M").success).toBe(false)
    expect(fullNameSchema.safeParse("x".repeat(61)).success).toBe(false)
    expect(fullNameSchema.safeParse("Jo").success).toBe(true)
  })
})

describe("otpSchema", () => {
  it("accepts exactly six digits", () => {
    expect(otpSchema.parse(" 012345 ")).toBe("012345")
  })

  it.each(["12345", "1234567", "12a456", "      "])("rejects %j", (value) => {
    expect(otpSchema.safeParse(value).success).toBe(false)
  })
})

describe("tokenIdSchema", () => {
  it("accepts Appwrite-style ids", () => {
    expect(tokenIdSchema.safeParse("6762a9f1c0de12345678").success).toBe(true)
  })

  it("rejects ids with path or query characters", () => {
    expect(tokenIdSchema.safeParse("../etc/passwd").success).toBe(false)
    expect(tokenIdSchema.safeParse("_leading").success).toBe(false)
    expect(tokenIdSchema.safeParse("a".repeat(37)).success).toBe(false)
  })
})

describe("requestCodeSchema", () => {
  it("requires a name for sign-up only", () => {
    expect(requestCodeSchema.safeParse({ mode: "sign-in", email: "a@b.co" }).success).toBe(true)
    expect(requestCodeSchema.safeParse({ mode: "sign-up", email: "a@b.co" }).success).toBe(false)
    expect(
      requestCodeSchema.safeParse({ mode: "sign-up", email: "a@b.co", fullName: "Ana Lima" })
        .success,
    ).toBe(true)
  })
})

describe("verifyCodeSchema", () => {
  it("parses a complete payload", () => {
    const parsed = verifyCodeSchema.parse({
      tokenId: "tok123",
      code: "123456",
      email: "A@B.co",
      next: "/files",
    })
    expect(parsed.email).toBe("a@b.co")
  })
})

describe("safeRedirectPath", () => {
  it.each([
    ["/files/images", "/files/images"],
    ["/trash?x=1#top", "/trash?x=1#top"],
    [undefined, "/dashboard"],
    ["", "/dashboard"],
    ["https://evil.example", "/dashboard"],
    ["//evil.example/path", "/dashboard"],
    ["/\\evil.example", "/dashboard"],
    ["javascript:alert(1)", "/dashboard"],
    ["/sign-in", "/dashboard"],
  ])("%j -> %j", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected)
  })
})
