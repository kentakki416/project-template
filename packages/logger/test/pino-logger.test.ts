import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"

import { logContext } from "../src/context"
import { PinoLogger } from "../src/pino-logger"

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjF9.c2lnbmF0dXJl"

describe("PinoLogger", () => {
  let stdoutWrite: MockInstance<typeof process.stdout.write>

  beforeEach(() => {
    stdoutWrite = vi.spyOn(process.stdout, "write").mockImplementation(() => true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /**
   * stdout に書いたものを、1 つの文字列につないで返す
   */
  const readStdout = (): string => stdoutWrite.mock.calls.map(([chunk]) => String(chunk)).join("")

  it("message と metadata の中の email・JWT を伏せて stdout に出す", () => {
    new PinoLogger().warn("login failed for taro@example.com", { authHeader: `Bearer ${JWT}`, contact: { email: "taro@example.com" } })

    const output = readStdout()
    expect(output).not.toContain("taro@example.com")
    expect(output).not.toContain(JWT)
    expect(output).toContain("login failed for [REDACTED]")
    expect(output).toContain("Bearer [REDACTED]")
  })

  it("error の message と stack の中の email を伏せる", () => {
    const error = new Error("Failed query: select 1\nparams: taro@example.com")

    new PinoLogger().error("query failed", error)

    const output = readStdout()
    expect(output).not.toContain("taro@example.com")
    expect(JSON.parse(output).err.message).toBe("Failed query: select 1\nparams: [REDACTED]")
  })

  it("ログのコンテキストを付けて出し、前に書いたログの metadata を後のログに持ち越さない", () => {
    const pinoLogger = new PinoLogger()
    const context = { requestId: "request-1" }

    logContext.run(context, () => {
      pinoLogger.info("API Request Received", { ip: "::1", path: "/api/memo" })
      pinoLogger.info("MemoService: Memos fetched")
    })

    const [receivedLog, fetchedLog] = readStdout().trim().split("\n").map((line) => JSON.parse(line))
    expect(receivedLog).toMatchObject({ ip: "::1", path: "/api/memo", requestId: "request-1" })
    expect(fetchedLog.requestId).toBe("request-1")
    expect(fetchedLog).not.toHaveProperty("ip")
    expect(fetchedLog).not.toHaveProperty("path")
    expect(context).toEqual({ requestId: "request-1" })
  })

  it("機密キーの値は、今までどおり伏せる", () => {
    new PinoLogger().info("signed in", { password: "plain-password" })

    const output = readStdout()
    expect(output).not.toContain("plain-password")
    expect(JSON.parse(output).password).toBe("[REDACTED]")
  })
})
