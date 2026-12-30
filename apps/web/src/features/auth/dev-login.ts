/**
 * 開発用のログインで、ログインするユーザーの名前を渡すクエリの名前
 */
export const DEV_LOGIN_USER_PARAM = "as"

/**
 * 開発用のログインで選べるユーザーの名前と、そのメールアドレス。packages/db/drizzle/seed.ts の dev ユーザーと一致させる
 */
export const DEV_LOGIN_USER_EMAILS: Record<string, string> = {
  alice: "alice@dev.local",
  bob: "bob@dev.local",
}
