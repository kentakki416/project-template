import "server-only"

import { cookies } from "next/headers"

export const ACCESS_TOKEN_COOKIE = "app_access_token"
export const REFRESH_TOKEN_COOKIE = "app_refresh_token"
export const OAUTH_REDIRECT_COOKIE = "app_oauth_redirect"
export const OAUTH_STATE_COOKIE = "app_oauth_state"

const isProduction = process.env.NODE_ENV === "production"

const ACCESS_TOKEN_MAX_AGE = 60 * 15
const REFRESH_TOKEN_MAX_AGE = 60 * 60 * 24 * 7

/**
 * access token と refresh token の cookie の sameSite は lax にする。Google から callback を経て画面へ移る遷移は外のサイトから始まるので、
 * strict だと最後の画面で cookie が送られない（サインインの CSRF は state で防ぐ）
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
 * access token の期限が近いかを返す。exp まで ACCESS_TOKEN_REFRESH_MARGIN_SECONDS 秒を切っているか、exp を読めないときに true
 */
export const isAccessTokenExpiringSoon = (token: string): boolean => {
  // 署名の検証は api がするので、ここでは payload の exp を読むだけにする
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
