/**
 * DATABASE_URL・REDIS_URL を env にして vitest.setup.ts を読み直し、env の書き換えを流す
 */
const runVitestSetupWith = async (env: { DATABASE_URL?: string, REDIS_URL?: string }): Promise<void> => {
  vi.stubEnv("DATABASE_URL", env.DATABASE_URL)
  vi.stubEnv("REDIS_URL", env.REDIS_URL)
  vi.resetModules()
  /**
   * vitest.setup.ts は env を書き換えるだけなので、読み直しても DB・Redis には繋がない
   */
  await import("./vitest.setup.js")
}

/**
 * env で vitest.setup.ts を流し、throw したエラーを vitest がログに出すときの文字列を返す。Error を throw しなければ undefined を返す
 */
const readErrorPrintedByVitestSetup = async (env: { DATABASE_URL?: string, REDIS_URL?: string }): Promise<string | undefined> => {
  const thrown = await runVitestSetupWith(env).then(() => undefined, (error: unknown) => error)
  if (!(thrown instanceof Error)) return undefined
  /**
   * vitest はエラーの message と独自のプロパティ（new URL の TypeError なら input）をログに出すので、そのすべてを並べる
   */
  return Object.getOwnPropertyNames(thrown).map((key) => String(Reflect.get(thrown, key))).join("\n")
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
      { DATABASE_URL: "postgresql://postgres:password@localhost:5433/project-template_dev" },
      { DATABASE_URL: undefined },
    ])("DATABASE_URL が $DATABASE_URL のとき、DB 名を project-template_test に置き換える", async ({ DATABASE_URL }) => {
      await runVitestSetupWith({ DATABASE_URL })
      expect(process.env.DATABASE_URL).toBe("postgresql://postgres:password@localhost:5433/project-template_test")
    })

    it("DATABASE_URL にクエリがあるとき、クエリを残して DB 名を置き換える", async () => {
      await runVitestSetupWith({ DATABASE_URL: "postgres://postgres:password@db.example.com:5432/app?sslmode=require" })
      expect(process.env.DATABASE_URL).toBe("postgres://postgres:password@db.example.com:5432/project-template_test?sslmode=require")
    })
  })

  describe("異常系", () => {
    it.each([
      { DATABASE_URL: "localhost:5433/project-template_dev", secret: "localhost:5433" },
      { DATABASE_URL: "mysql://root:mysql-secret@localhost:3306/app", secret: "mysql-secret" },
      { DATABASE_URL: "postgresql://:pa#ss@localhost:5433/app", secret: "pa#ss" },
    ])("DATABASE_URL が $DATABASE_URL のとき、テスト用の DB に置き換えられないので、値を含めずに throw する", async ({ DATABASE_URL, secret }) => {
      const printed = await readErrorPrintedByVitestSetup({ DATABASE_URL })
      expect(printed).toBeDefined()
      expect(printed).not.toContain(secret)
    })

    it("REDIS_URL にスキームが無いとき、DB 1 に置き換えられないので throw する", async () => {
      await expect(runVitestSetupWith({ REDIS_URL: "localhost:6380" })).rejects.toThrow()
    })

    it.each([
      { REDIS_URL: "127.0.0.1:6380", secret: "127.0.0.1:6380" },
      { REDIS_URL: "redis://:pa#ss@localhost:6380/0", secret: "pa#ss" },
    ])("REDIS_URL が URL として読めない $REDIS_URL のとき、値を含めずに throw する", async ({ REDIS_URL, secret }) => {
      const printed = await readErrorPrintedByVitestSetup({ REDIS_URL })
      expect(printed).toBeDefined()
      expect(printed).not.toContain(secret)
    })
  })
})
