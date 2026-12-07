type VitestSetupEnv = {
  DB_NAME?: string
  REDIS_URL?: string
  TEST_DB_NAME?: string
  TEST_REDIS_DB?: string
}

/**
 * TEST_DB_NAME・TEST_REDIS_DB は worktree ごとに分けて流すときに外から入っているので、渡されなければ消してから読み直す
 */
const runVitestSetupWith = async (env: VitestSetupEnv): Promise<void> => {
  vi.stubEnv("DB_NAME", env.DB_NAME)
  vi.stubEnv("REDIS_URL", env.REDIS_URL)
  vi.stubEnv("TEST_DB_NAME", env.TEST_DB_NAME)
  vi.stubEnv("TEST_REDIS_DB", env.TEST_REDIS_DB)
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

    it("TEST_DB_NAME・TEST_REDIS_DB があれば、開発用の DB_NAME と REDIS_URL をその DB と番号に置き換える", async () => {
      await runVitestSetupWith({
        DB_NAME: "project-template_dev",
        REDIS_URL: "redis://localhost:6380",
        TEST_DB_NAME: "project-template_grammar_test",
        TEST_REDIS_DB: "3",
      })
      expect({ DB_NAME: process.env.DB_NAME, REDIS_URL: process.env.REDIS_URL }).toEqual({
        DB_NAME: "project-template_grammar_test",
        REDIS_URL: "redis://localhost:6380/3",
      })
    })
  })

  describe("異常系", () => {
    it.each(["localhost:6380", "redis:6380"])("REDIS_URL が %s のとき、DB の番号を置き換えられないので throw する", async (REDIS_URL) => {
      await expect(runVitestSetupWith({ REDIS_URL })).rejects.toThrow()
    })

    it.each([
      { TEST_DB_NAME: "project-template_dev", TEST_REDIS_DB: "3" },
      { TEST_DB_NAME: "project-template_dev_test", TEST_REDIS_DB: "3" },
      { TEST_DB_NAME: "project-template_grammar_test", TEST_REDIS_DB: undefined },
    ])("TEST_DB_NAME が $TEST_DB_NAME、TEST_REDIS_DB が $TEST_REDIS_DB のとき、throw する", async (env) => {
      await expect(runVitestSetupWith(env)).rejects.toThrow()
    })

    it.each([
      { REDIS_URL: "127.0.0.1:6380", secret: "127.0.0.1:6380" },
      { REDIS_URL: "redis://:pa#ss@localhost:6380/0", secret: "pa#ss" },
    ])("REDIS_URL が URL として読めない $REDIS_URL のとき、値も cause も含めずに throw する", async ({ REDIS_URL, secret }) => {
      const thrown = await runVitestSetupWith({ REDIS_URL }).then(() => undefined, (error: unknown) => error)
      expect(thrown).toBeInstanceOf(Error)
      /**
       * vitest はエラーの message・stack と独自のプロパティ（new URL の TypeError なら input）をログに出すので、そのどれにも値が無いことを見る。
       * cause に元の TypeError を付けると、その input も出る
       */
      const printed = Object.getOwnPropertyNames(thrown).map((key) => String(Reflect.get(thrown as object, key)))
      expect(printed.join("\n")).not.toContain(secret)
      expect(Reflect.has(thrown as object, "cause")).toBe(false)
    })
  })
})
