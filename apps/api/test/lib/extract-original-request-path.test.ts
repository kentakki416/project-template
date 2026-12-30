import express from "express"
import request from "supertest"

import { extractOriginalRequestPath } from "../../src/lib/extract-original-request-path"

/**
 * /api/memo に mount した router の中で、extractOriginalRequestPath の結果を返すテスト用の app を作る
 */
const buildApp = (): express.Express => {
  const memoRouter = express.Router()
  memoRouter.get("/", (req, res) => {
    res.json({ path: extractOriginalRequestPath(req) })
  })
  memoRouter.get("/:id", (req, res) => {
    res.json({ path: extractOriginalRequestPath(req) })
  })

  const app = express()
  app.use("/api/memo", memoRouter)
  return app
}

describe("extractOriginalRequestPath", () => {
  describe("正常系", () => {
    it.each([
      ["/api/memo", "/api/memo"],
      ["/api/memo/8", "/api/memo/8"],
      ["/api/memo/8?q=taro.yamada%40example.com", "/api/memo/8"],
    ])("router の中で %s を受けたとき、mount 先を含みクエリ文字列を除いた %s を返す", async (url, expectedPath) => {
      const res = await request(buildApp()).get(url).expect(200)

      expect(res.body).toEqual({ path: expectedPath })
    })
  })
})
