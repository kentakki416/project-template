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

/**
 * `pnpm test` は dotenvx で .env.local の REDIS_URL（DB の番号なし＝開発用の DB 0）を入れるので、未設定のときだけ補う形だと、
 * テストのたびに cleanupTestRedis の FLUSHDB が開発用の Redis（refresh token など）を空にしてしまう
 */
const testRedisUrl = new URL(process.env.REDIS_URL || "redis://localhost:6380")
testRedisUrl.pathname = "/1"
process.env.REDIS_URL = testRedisUrl.toString()
