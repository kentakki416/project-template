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

    it.each([
      { DB_NAME: "project-template_dev" },
      { DB_NAME: undefined },
    ])("DB_NAME が $DB_NAME のとき、project-template_test に置き換える", async ({ DB_NAME }) => {
      await runVitestSetupWith({ DB_NAME })
      expect(process.env.DB_NAME).toBe("project-template_test")
    })
  })
})
