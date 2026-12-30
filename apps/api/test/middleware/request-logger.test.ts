import express from "express"
import request from "supertest"

import { logger } from "@repo/logger"

import { requestLogger } from "../../src/middleware/request-logger"

/**
 * requestLogger を掛け、/api/memo に mount した router の GET / で 200 を返し、GET /slow ではレスポンスを返さないテスト用の app を作る
 */
const buildApp = (): express.Express => {
  const memoRouter = express.Router()
  memoRouter.get("/", (_req, res) => {
    res.status(200).json({ ok: true })
  })
  memoRouter.get("/slow", () => undefined)

  const app = express()
  app.use(requestLogger)
  app.use("/api/memo", memoRouter)
  return app
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("requestLogger", () => {
  describe("正常系", () => {
    it("router の中で返したリクエストでも、送り終えたときのログに mount 先を含むパスを書く", async () => {
      const infoSpy = vi.spyOn(logger, "info")

      await request(buildApp()).get("/api/memo").expect(200)

      /**
       * 受けたときのログには statusCode が無いので、statusCode で送り終えたときのログを見分ける
       */
      await vi.waitFor(() => {
        expect(infoSpy).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ path: "/api/memo", statusCode: 200 }))
      })
    })

    it.each(["/api/health", "/api/health?probe=1"])("ログを書かないパスの %s では、アクセスログを書かない", async (url) => {
      const infoSpy = vi.spyOn(logger, "info")

      await request(buildApp()).get(url)

      expect(infoSpy).not.toHaveBeenCalled()
    })

    it("ログを書かないパスの下の /api/health/x では、アクセスログを書く", async () => {
      const infoSpy = vi.spyOn(logger, "info")

      await request(buildApp()).get("/api/health/x")

      await vi.waitFor(() => {
        expect(infoSpy).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ path: "/api/health/x", statusCode: 404 }))
      })
    })
  })

  describe("異常系", () => {
    it("router の中で途中で切れたリクエストでも、warn のログに mount 先を含むパスを書く", async () => {
      const warnSpy = vi.spyOn(logger, "warn")

      await expect(request(buildApp()).get("/api/memo/slow").timeout(100)).rejects.toThrow()

      await vi.waitFor(() => {
        expect(warnSpy).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ path: "/api/memo/slow" }))
      })
    })
  })
})
