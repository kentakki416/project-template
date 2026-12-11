import { sql } from "@repo/db"

import { cleanupTestData, disconnectTestDb, disconnectTestRedis, testDb } from "./setup"

/**
 * 守りが壊れていても消えるものが無いよう、テーブルの無い使い捨ての DB にする
 */
const GUARD_CHECK_DATABASE_NAME = "project-template_guardcheck"

/**
 * 守りを確かめるための空の DB（GUARD_CHECK_DATABASE_NAME）を、あれば消してから作り直す
 */
const createGuardCheckDatabase = async (): Promise<void> => {
  await testDb.execute(sql.raw(`DROP DATABASE IF EXISTS "${GUARD_CHECK_DATABASE_NAME}"`))
  await testDb.execute(sql.raw(`CREATE DATABASE "${GUARD_CHECK_DATABASE_NAME}"`))
}

/**
 * 守りを確かめるための DB を、あれば消す
 */
const dropGuardCheckDatabase = async (): Promise<void> => {
  await testDb.execute(sql.raw(`DROP DATABASE IF EXISTS "${GUARD_CHECK_DATABASE_NAME}"`))
}

/**
 * DB_NAME を守りを確かめるための DB にして setup.ts を読み直し、その DB に繋いだ setup.ts のモジュールを返す。読み直した後は env を戻す
 */
const importSetupConnectedToGuardCheckDatabase = async () => {
  /**
   * setup.ts は読み込んだときの env で client を作る。DATABASE_URL は未設定のこともある（packages/db の既定の URL に繋ぐ）ので、
   * URL は組み立てずに DB_NAME で DB 名だけを差し替える
   */
  vi.stubEnv("DB_NAME", GUARD_CHECK_DATABASE_NAME)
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
      await createGuardCheckDatabase()
      const setup = await importSetupConnectedToGuardCheckDatabase()
      try {
        /**
         * DB への接続の失敗では通らないよう、守りが投げる型で確かめる
         */
        await expect(setup.cleanupTestData()).rejects.toBeInstanceOf(setup.forTesting.NotTestDatabaseError)
      } finally {
        await setup.disconnectTestDb()
        await setup.disconnectTestRedis()
        await dropGuardCheckDatabase()
      }
    })
  })
})
