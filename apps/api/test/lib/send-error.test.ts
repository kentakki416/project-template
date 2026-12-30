import express from "express"
import request from "supertest"

import { notFoundError } from "@repo/errors"
import { logger } from "@repo/logger"

import { sendError } from "../../src/lib/send-error"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("sendError", () => {
  describe("正常系", () => {
    it("router の中で返した業務エラーのログに、mount 先を含みクエリ文字列を除いたパスを書く", async () => {
      const warnSpy = vi.spyOn(logger, "warn")
      const memoRouter = express.Router()
      memoRouter.get("/:id", (req, res) => {
        sendError(req, res, notFoundError("Memo not found"))
      })
      const app = express()
      app.use("/api/memo", memoRouter)

      await request(app).get("/api/memo/999?q=taro").expect(404)

      expect(warnSpy).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ path: "/api/memo/999" }))
    })
  })
})
