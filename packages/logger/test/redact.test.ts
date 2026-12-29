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

    it.each([`token%3D${JWT}`, `Bearer%20${JWT}`, `%22${JWT}%22`])("URL エンコードした文字列の中の JWT を伏せる（%s）", (text) => {
      expect(redactSensitiveText(text)).not.toContain("eyJ")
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

    it.each([
      ["後に空白を挟んで CVV が続く", "4242424242424242 123", "[REDACTED] 123"],
      ["ハイフン区切りの後に空白を挟んで CVV が続く", "4242-4242-4242-4242 123", "[REDACTED] 123"],
      ["後に空白を挟んで有効期限が続く", "4242 4242 4242 4242 12/28", "[REDACTED] 12/28"],
      ["前に空白を挟んで数字がある", "123 4242424242424242", "123 [REDACTED]"],
      ["区切りを挟んで 20 桁以上続く", "4242 4242 4242 4242 4242", "[REDACTED] 4242"],
    ])("カード番号の%s並び（%s）は、カード番号の部分だけを伏せる", (_label, text, expected) => {
      expect(redactSensitiveText(text)).toBe(expected)
    })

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
      ["数字の並びがカード番号の形になる UUID", "10c2c229-7060-4288-9872-40cb4877d18a"],
      ["英字に続く 16 桁の数字", "card4242424242424242"],
      ["email の形でない @", "@repo/logger"],
      ["stack の pnpm のパス", "at node_modules/.pnpm/drizzle-orm@1.0.0-rc.4_@electric-sql+pglite@0.3.2/node_modules/drizzle-orm/errors.cjs:15"],
    ])("%s（%s）は変えない", (_label, text) => {
      expect(redactSensitiveText(text)).toBe(text)
    })
  })

  it.each([
    ["@ の前に英数字が長く続く", `${"a".repeat(64_000)}@`],
    ["eyJ が長く続く", "eyJ".repeat(21_000)],
    ["1 桁の数字が空白を挟んで長く続く", "4 ".repeat(32_000)],
  ])("%s 6 万文字ほどの文字列でも、500ms 以内に返す", (_label, text) => {
    const startedAt = performance.now()
    redactSensitiveText(text)

    expect(performance.now() - startedAt).toBeLessThan(500)
  })
})

describe("redactMetadata", () => {
  it("入れ子のオブジェクトと配列の中の文字列の email を伏せる", () => {
    const metadata = { emails: ["hanako@example.com"], user: { id: 1, contact: "taro@example.com" } }

    expect(redactMetadata(metadata)).toEqual({ emails: ["[REDACTED]"], user: { id: 1, contact: "[REDACTED]" } })
  })

  it("オブジェクトのキーの中の email も伏せる", () => {
    expect(redactMetadata({ failedByEmail: { "taro@example.com": 1 } })).toEqual({ failedByEmail: { "[REDACTED]": 1 } })
  })

  it("機密キーの値は、値の形によらず伏せる", () => {
    expect(redactMetadata({ password: "plain-password", userId: 1 })).toEqual({ password: "[REDACTED]", userId: 1 })
  })

  it("Error は message と stack を伏せて写し、Date は ISO 8601 の文字列にする", () => {
    const error = new Error("failed for taro@example.com")

    const redactedMetadata = redactMetadata({ at: new Date("2026-12-30T00:00:00.000Z"), error })

    expect(redactedMetadata).toEqual({
      at: "2026-12-30T00:00:00.000Z",
      error: { message: "failed for [REDACTED]", stack: expect.stringContaining("Error: failed for [REDACTED]") },
    })
    expect(JSON.stringify(redactedMetadata)).not.toContain("taro@example.com")
  })

  it("自分を含むオブジェクトに戻る参照は [Circular] にし、同じオブジェクトを 2 か所から指す参照はそのまま写す", () => {
    const shared = { id: 1 }
    const parent: Record<string, unknown> = { first: shared, second: shared }
    parent.self = parent

    expect(redactMetadata(parent)).toEqual({ first: { id: 1 }, second: { id: 1 }, self: "[Circular]" })
  })
})
