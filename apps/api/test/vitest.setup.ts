/**
 * setupFiles はテストモジュールの import より前に実行されるので、環境変数を参照する src/ 配下のモジュール
 * （env.ts など）が読み込まれる前に値を設定できる
 */
process.env.LOGGER_TYPE = process.env.LOGGER_TYPE || "silent"

/**
 * JWT secret は src/env.ts の apiEnvSchema で min(32) 制約があるため、
 * テスト用デフォルトも 32 文字以上にする
 */
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET || "test-jwt-access-secret-at-least-32-chars"
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET || "test-jwt-refresh-secret-at-least-32-chars"
process.env.JWT_ADMIN_ACCESS_SECRET =
  process.env.JWT_ADMIN_ACCESS_SECRET || "test-jwt-admin-access-secret-at-least-32-chars"
process.env.JWT_ADMIN_REFRESH_SECRET =
  process.env.JWT_ADMIN_REFRESH_SECRET || "test-jwt-admin-refresh-secret-at-least-32-chars"
process.env.JWT_ACCESS_EXPIRATION = process.env.JWT_ACCESS_EXPIRATION || "15m"
process.env.JWT_REFRESH_EXPIRATION = process.env.JWT_REFRESH_EXPIRATION || "7d"

const TEST_DATABASE_NAME = "project-template_test"

const INVALID_DATABASE_URL_MESSAGE = `DATABASE_URL must start with postgres:// or postgresql:// so that tests can switch to ${TEST_DATABASE_NAME}`

const INVALID_REDIS_URL_MESSAGE = "REDIS_URL must start with redis:// or rediss:// so that tests can switch to DB 1"

/**
 * value の URL の path を pathname に置き換えた URL を返す。URL として読めないか、スキームが protocols に無いか、
 * path が置き換わらないときは、値を含めずに invalidMessage のエラーを throw する
 */
const replaceUrlPathname = (value: string, pathname: string, options: { invalidMessage: string, protocols: string[] }): string => {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    /**
     * new URL の TypeError は input に値（password を含みうる）をそのまま持ち、vitest はそれもログに出すので、値を含めずに投げ直す
     */
    throw new Error(options.invalidMessage)
  }
  url.pathname = pathname
  /**
   * スキームの無い値（localhost:6380 など）は、new URL が localhost: をスキームとして読んで pathname の代入を無視し、
   * そのまま繋ぐと開発用の DB に繋がる。値の形によらず開発用の DB を空にしないよう、置き換わったかを確かめる
   */
  if (!options.protocols.includes(url.protocol) || url.pathname !== pathname) {
    throw new Error(options.invalidMessage)
  }
  return url.toString()
}

/**
 * `pnpm test` は dotenvx で .env.local の DATABASE_URL（開発用の project-template_dev の DB）を入れるので、未設定のときだけ補う形だと、
 * テストのたびに cleanupTestData の TRUNCATE が開発用の DB を空にしてしまう
 */
process.env.DATABASE_URL = replaceUrlPathname(
  process.env.DATABASE_URL || "postgresql://postgres:password@localhost:5433/project-template_dev",
  `/${TEST_DATABASE_NAME}`,
  { invalidMessage: INVALID_DATABASE_URL_MESSAGE, protocols: ["postgres:", "postgresql:"] },
)

/**
 * `pnpm test` は dotenvx で .env.local の REDIS_URL（DB の番号なし＝開発用の DB 0）を入れるので、未設定のときだけ補う形だと、
 * テストのたびに cleanupTestRedis の FLUSHDB が開発用の Redis（refresh token など）を空にしてしまう
 */
process.env.REDIS_URL = replaceUrlPathname(
  process.env.REDIS_URL || "redis://localhost:6380",
  "/1",
  { invalidMessage: INVALID_REDIS_URL_MESSAGE, protocols: ["redis:", "rediss:"] },
)
