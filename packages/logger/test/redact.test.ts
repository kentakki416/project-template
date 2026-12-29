import { describe, expect, it } from "vitest"

import { redactMetadata, redactSensitiveText } from "../src/redact"

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjF9.c2lnbmF0dXJl_-x"

describe("redactSensitiveText", () => {
  describe("伏せる", () => {
    it("文の中の email だけを伏せる", () => {
      expect(redactSensitiveText("login failed for taro@example.com today")).toBe("login failed for [REDACTED] today")
    })

    it("JWT を伏せる", () => {
      expect(redactSensitiveText(`token=${JWT}`)).toBe("token=[REDACTED]")
    })

    it("Bearer の後のトークンを伏せ、Bearer は残す", () => {
      expect(redactSensitiveText("Authorization: Bearer abc.def")).toBe("Authorization: Bearer [REDACTED]")
    })

    it.each(["4242 4242 4242 4242", "4242-4242-4242-4242", "4242424242424242", "378282246310005"])(
      "カード番号 %s を伏せる",
      (cardNumber) => {
        expect(redactSensitiveText(`card: ${cardNumber}.`)).toBe("card: [REDACTED].")
      },
    )

    it("drizzle のエラーの message の params に入った email を伏せる", () => {
      const message = "Failed query: select \"id\" from \"users\" where \"email\" = $1\nparams: taro@example.com"

      expect(redactSensitiveText(message)).toBe(
        "Failed query: select \"id\" from \"users\" where \"email\" = $1\nparams: [REDACTED]",
      )
    })
  })

  describe("伏せない", () => {
    it.each([
      ["UUID", "550e8400-e29b-41d4-a716-446655440000"],
      ["trace ID", "4bf92f3577b34da6a3ce929d0e0e4736"],
      ["13 桁の時刻", "1767000000000"],
      ["Luhn の検査に通る 13 桁の時刻", "1767000000003"],
      ["10 桁の数字", "1234567890"],
      ["Luhn の検査に通らない 16 桁の数字", "4242424242424241"],
      ["一部が Luhn の検査に通る 20 桁の数字", "42424242424242424242"],
      ["email の形でない @", "@repo/logger"],
      ["stack の pnpm のパス", "at node_modules/.pnpm/drizzle-orm@1.0.0-rc.4_@electric-sql+pglite@0.3.2/node_modules/drizzle-orm/errors.cjs:15"],
    ])("%s（%s）は変えない", (_label, text) => {
      expect(redactSensitiveText(text)).toBe(text)
    })
  })
})

describe("redactMetadata", () => {
  it("入れ子のオブジェクトと配列の中の文字列の email を伏せる", () => {
    const metadata = { emails: ["hanako@example.com"], user: { contact: "taro@example.com", id: 1 } }

    expect(redactMetadata(metadata)).toEqual({ emails: ["[REDACTED]"], user: { contact: "[REDACTED]", id: 1 } })
  })

  it("機密キーの値は、値の形によらず伏せる", () => {
    expect(redactMetadata({ password: "plain-password", userId: 1 })).toEqual({ password: "[REDACTED]", userId: 1 })
  })
})
