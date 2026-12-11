import "server-only"

import { cookies } from "next/headers"

export const ACCESS_TOKEN_COOKIE = "app_access_token"
export const REFRESH_TOKEN_COOKIE = "app_refresh_token"
export const OAUTH_STATE_COOKIE = "app_oauth_state"

const isProduction = process.env.NODE_ENV === "production"

const ACCESS_TOKEN_MAX_AGE = 60 * 15
const REFRESH_TOKEN_MAX_AGE = 60 * 60 * 24 * 7

/**
 * access / refresh の cookie の属性。cookies()（Server Action / Route Handler）と
 * proxy の NextResponse の両方から同じ属性で書くために export する。
 *
 * sameSite="lax" を使う理由:
 * OAuth コールバック（google.com → /api/auth/callback/google → /）は cross-site 起点の
 * 連鎖ナビゲーションになるため、strict だと最終遷移先で cookie が送信されず
 * proxy が認証無しと判定してしまう。CSRF は state パラメータで対策済み。
 */
export const ACCESS_TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  maxAge: ACCESS_TOKEN_MAX_AGE,
  path: "/",
  sameSite: "lax",
  secure: isProduction,
} as const

export const REFRESH_TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  maxAge: REFRESH_TOKEN_MAX_AGE,
  path: "/",
  sameSite: "lax",
  secure: isProduction,
} as const

/**
 * access token の期限がこの秒数を切っていたら「期限が近い」とみなす。
 * proxy が先に更新しておき、api に届くまでの間に期限が切れて 401 になるのを避けるため
 */
const ACCESS_TOKEN_REFRESH_MARGIN_SECONDS = 30

/**
 * access token の期限が近いかを判定する。payload の exp まで 30 秒を切っているか、exp を読めないときに true を返す。署名は検証しない
 */
export const isAccessTokenExpiringSoon = (token: string): boolean => {
  /**
   * 署名の検証は api が行うので、ここでは payload の exp を読むだけにする
   */
  try {
    const payload = token.split(".")[1] ?? ""
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"))
    const { exp } = JSON.parse(json) as { exp?: unknown }
    if (typeof exp !== "number") return true
    return exp - ACCESS_TOKEN_REFRESH_MARGIN_SECONDS <= Date.now() / 1000
  } catch {
    return true
  }
}

/**
 * access token と refresh token を cookie に保存する。cookie を書き換える関数（set・clear で始まるもの）は
 * Server Action と Route Handler の中でだけ動く（Server Component の中では cookie を書けない）
 */
export const setAuthCookies = async (accessToken: string, refreshToken: string) => {
  const cookieStore = await cookies()
  cookieStore.set(ACCESS_TOKEN_COOKIE, accessToken, ACCESS_TOKEN_COOKIE_OPTIONS)
  cookieStore.set(REFRESH_TOKEN_COOKIE, refreshToken, REFRESH_TOKEN_COOKIE_OPTIONS)
}

/**
 * access token と refresh token の cookie を消し、ログインしていない状態にする
 */
export const clearAuthCookies = async () => {
  const cookieStore = await cookies()
  cookieStore.delete(ACCESS_TOKEN_COOKIE)
  cookieStore.delete(REFRESH_TOKEN_COOKIE)
}

/**
 * access token の cookie だけを消す。refresh token の cookie は残す
 */
export const clearAccessTokenCookie = async () => {
  const cookieStore = await cookies()
  cookieStore.delete(ACCESS_TOKEN_COOKIE)
}

/**
 * cookie に保存した access token を返す。無ければ null
 */
export const getAccessToken = async (): Promise<string | null> => {
  const cookieStore = await cookies()
  return cookieStore.get(ACCESS_TOKEN_COOKIE)?.value ?? null
}

/**
 * cookie に保存した refresh token を返す。無ければ null
 */
export const getRefreshToken = async (): Promise<string | null> => {
  const cookieStore = await cookies()
  return cookieStore.get(REFRESH_TOKEN_COOKIE)?.value ?? null
}
