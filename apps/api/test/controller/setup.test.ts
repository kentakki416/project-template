import { cleanupTestData, disconnectTestDb, disconnectTestRedis } from "./setup"

/**
 * テスト用でない DB の例として、Postgres が必ず持つ管理用の DB（postgres）に繋いだ setup.ts を読み直す
 */
const importSetupConnectedToMaintenanceDatabase = async () => {
  /**
   * setup.ts は読み込んだときの env で client を作る。DATABASE_URL は未設定のこともある（packages/db の既定の URL に繋ぐ）ので、
   * URL は組み立てずに DB_NAME で DB 名だけを差し替える
   */
  vi.stubEnv("DB_NAME", "postgres")
  vi.resetModules()
  try {
    return await import("./setup.js")
  } finally {
    vi.unstubAllEnvs()
  }
}

afterAll(async () => {
  await disconnectTestDb()
  await disconnectTestRedis()
})

describe("cleanupTestData", () => {
  describe("正常系", () => {
    it("名前が _test で終わる DB に繋いでいれば通る", async () => {
      await expect(cleanupTestData()).resolves.toBeUndefined()
    })
  })

  describe("異常系", () => {
    it("名前が _test で終わらない DB に繋いでいれば throw する", async () => {
      const setup = await importSetupConnectedToMaintenanceDatabase()
      try {
        /**
         * DB への接続の失敗では通らないよう、守りが投げる型で確かめる
         */
        await expect(setup.cleanupTestData()).rejects.toBeInstanceOf(setup.forTesting.NotTestDatabaseError)
      } finally {
        await setup.disconnectTestDb()
        await setup.disconnectTestRedis()
      }
    })
  })
})
