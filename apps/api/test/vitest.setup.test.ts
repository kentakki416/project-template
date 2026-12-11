/**
 * DB_NAME・REDIS_URL を env にして vitest.setup.ts を読み直し、env の書き換えを流す
 */
const runVitestSetupWith = async (env: { DB_NAME?: string, REDIS_URL?: string }): Promise<void> => {
  vi.stubEnv("DB_NAME", env.DB_NAME)
  vi.stubEnv("REDIS_URL", env.REDIS_URL)
  vi.resetModules()
  /**
   * vitest.setup.ts は env を書き換えるだけなので、読み直しても DB・Redis には繋がない
   */
  await import("./vitest.setup.js")
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("vitest.setup", () => {
  describe("正常系", () => {
    it.each([
      { REDIS_URL: "redis://localhost:6380" },
      { REDIS_URL: "redis://localhost:6380/0" },
      { REDIS_URL: undefined },
    ])("REDIS_URL が $REDIS_URL のとき、DB 1 に置き換える", async ({ REDIS_URL }) => {
      await runVitestSetupWith({ REDIS_URL })
      expect(process.env.REDIS_URL).toBe("redis://localhost:6380/1")
    })

    it("REDIS_URL が rediss:// のとき、スキームを残して DB 1 に置き換える", async () => {
      await runVitestSetupWith({ REDIS_URL: "rediss://localhost:6380/0" })
      expect(process.env.REDIS_URL).toBe("rediss://localhost:6380/1")
    })

    it.each([
      { DB_NAME: "project-template_dev" },
      { DB_NAME: undefined },
    ])("DB_NAME が $DB_NAME のとき、project-template_test に置き換える", async ({ DB_NAME }) => {
      await runVitestSetupWith({ DB_NAME })
      expect(process.env.DB_NAME).toBe("project-template_test")
    })
  })

  describe("異常系", () => {
    it("REDIS_URL にスキームが無いとき、DB 1 に置き換えられないので throw する", async () => {
      await expect(runVitestSetupWith({ REDIS_URL: "localhost:6380" })).rejects.toThrow()
    })

    it.each([
      { REDIS_URL: "127.0.0.1:6380", secret: "127.0.0.1:6380" },
      { REDIS_URL: "redis://:pa#ss@localhost:6380/0", secret: "pa#ss" },
    ])("REDIS_URL が URL として読めない $REDIS_URL のとき、値を含めずに throw する", async ({ REDIS_URL, secret }) => {
      const thrown = await runVitestSetupWith({ REDIS_URL }).then(() => undefined, (error: unknown) => error)
      expect(thrown).toBeInstanceOf(Error)
      /**
       * vitest はエラーの message と独自のプロパティ（new URL の TypeError なら input）をログに出すので、そのどれにも値が無いことを見る
       */
      const printed = Object.getOwnPropertyNames(thrown).map((key) => String(Reflect.get(thrown as object, key)))
      expect(printed.join("\n")).not.toContain(secret)
    })
  })
})
