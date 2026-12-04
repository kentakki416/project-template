import { createDrizzleClient } from "@repo/db"

import { disconnectTestDb, disconnectTestRedis, forTesting, testDb } from "./setup"

const { assertConnectedToTestDatabase } = forTesting

/**
 * テスト用でない DB の例として、Postgres が必ず持つ管理用の DB（postgres）に繋ぐ。
 * DATABASE_URL は未設定のこともある（packages/db の既定の URL に繋ぐ）ので、URL は組み立てずに DB_NAME で DB 名だけを差し替える
 */
const createMaintenanceDatabaseClient = () => {
  vi.stubEnv("DB_NAME", "postgres")
  try {
    return createDrizzleClient()
  } finally {
    vi.unstubAllEnvs()
  }
}

afterAll(async () => {
  await disconnectTestDb()
  await disconnectTestRedis()
})

describe("assertConnectedToTestDatabase", () => {
  describe("正常系", () => {
    it("名前が _test で終わる DB に繋いでいれば通る", async () => {
      await expect(assertConnectedToTestDatabase(testDb)).resolves.toBeUndefined()
    })
  })

  describe("異常系", () => {
    it("名前が _test で終わらない DB に繋いでいれば throw する", async () => {
      const client = createMaintenanceDatabaseClient()
      try {
        await expect(assertConnectedToTestDatabase(client)).rejects.toThrow()
      } finally {
        await client.$disconnect()
      }
    })
  })
})
