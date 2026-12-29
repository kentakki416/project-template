import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"

import { WinstonLogger } from "../src/winston-logger"

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjF9.c2lnbmF0dXJl"

/**
 * winston の Console の transport は、Node が process.stdout を割り当てる `console._stdout` に書く
 */
const consoleStdout = (console as unknown as { _stdout: NodeJS.WriteStream })._stdout

describe("WinstonLogger", () => {
  let stdoutWrite: MockInstance<typeof consoleStdout.write>

  beforeEach(() => {
    stdoutWrite = vi.spyOn(consoleStdout, "write").mockImplementation(() => true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /**
   * stdout に書いたものを、1 つの文字列につないで返す
   */
  const readStdout = (): string => stdoutWrite.mock.calls.map(([chunk]) => String(chunk)).join("")

  it("message と metadata の中の email・JWT を伏せて stdout に出す", () => {
    new WinstonLogger().warn("login failed for taro@example.com", { authHeader: `Bearer ${JWT}`, contact: { email: "taro@example.com" } })

    const output = readStdout()
    expect(output).not.toContain("taro@example.com")
    expect(output).not.toContain(JWT)
    expect(output).toContain("login failed for [REDACTED]")
    expect(output).toContain("Bearer [REDACTED]")
  })

  it("error の message と stack の中の email を伏せる", () => {
    const error = new Error("Failed query: select 1\nparams: taro@example.com")

    new WinstonLogger().error("query failed", error)

    const output = readStdout()
    expect(output).not.toContain("taro@example.com")
    expect(output).toContain("params: [REDACTED]")
  })

  it("機密キーの値は、今までどおり伏せる", () => {
    new WinstonLogger().info("signed in", { password: "plain-password" })

    const output = readStdout()
    expect(output).not.toContain("plain-password")
    expect(output).toContain("[REDACTED]")
  })
})
