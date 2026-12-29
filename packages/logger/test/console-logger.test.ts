import { afterEach, describe, expect, it, vi } from "vitest"

import { ConsoleLogger } from "../src/console-logger"

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjF9.c2lnbmF0dXJl"

describe("ConsoleLogger", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("message と metadata の中の email・JWT を伏せて console.warn に出す", () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined)

    new ConsoleLogger().warn("login failed for taro@example.com", { authHeader: `Bearer ${JWT}`, contact: { email: "taro@example.com" } })

    const output = String(consoleWarn.mock.calls[0]?.[0])
    expect(output).not.toContain("taro@example.com")
    expect(output).not.toContain(JWT)
    expect(JSON.parse(output)).toMatchObject({
      authHeader: "Bearer [REDACTED]",
      contact: { email: "[REDACTED]" },
      message: "login failed for [REDACTED]",
    })
  })

  it("error の message と stack の中の email を伏せて console.error に出す", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const error = new Error("Failed query: select 1\nparams: taro@example.com")

    new ConsoleLogger().error("query failed", error)

    const output = String(consoleError.mock.calls[0]?.[0])
    expect(output).not.toContain("taro@example.com")
    expect(JSON.parse(output).error).toBe("Failed query: select 1\nparams: [REDACTED]")
  })

  it("機密キーの値は、今までどおり伏せる", () => {
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => undefined)

    new ConsoleLogger().info("signed in", { password: "plain-password" })

    expect(JSON.parse(String(consoleLog.mock.calls[0]?.[0])).password).toBe("[REDACTED]")
  })
})
