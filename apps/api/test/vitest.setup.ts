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

/**
 * .env.local の DB_NAME は開発用の project-template_dev なので、未設定のときだけ補う形だと、`pnpm test` を通さずに
 * .env.local を読ませて vitest を流したときに、cleanupTestData の TRUNCATE が開発用の DB を空にしてしまう
 */
process.env.DB_NAME = "project-template_test"

const INVALID_REDIS_URL_MESSAGE = "REDIS_URL must start with redis:// or rediss:// so that tests can switch to DB 1"

/**
 * REDIS_URL を URL として読む。読めなければ、値を含めないエラーを throw する
 */
const parseRedisUrl = (value: string): URL => {
  try {
    return new URL(value)
  } catch {
    /**
     * new URL の TypeError は input に値（password を含みうる）をそのまま持ち、vitest はそれもログに出すので、値を含めずに投げ直す
     */
    throw new Error(INVALID_REDIS_URL_MESSAGE)
  }
}

/**
 * `pnpm test` は dotenvx で .env.local の REDIS_URL（DB の番号なし＝開発用の DB 0）を入れるので、未設定のときだけ補う形だと、
 * テストのたびに cleanupTestRedis の FLUSHDB が開発用の Redis（refresh token など）を空にしてしまう
 */
const testRedisUrl = parseRedisUrl(process.env.REDIS_URL || "redis://localhost:6380")
testRedisUrl.pathname = "/1"
/**
 * スキームの無い値（localhost:6380 など）は、new URL が localhost: をスキームとして読んで pathname の代入を無視し、
 * ioredis はその値を DB 0 として繋ぐ。値の形によらず開発用の DB 0 を FLUSHDB しないよう、置き換わったかを確かめる
 */
if (!["redis:", "rediss:"].includes(testRedisUrl.protocol) || testRedisUrl.pathname !== "/1") {
  throw new Error(INVALID_REDIS_URL_MESSAGE)
}
process.env.REDIS_URL = testRedisUrl.toString()
