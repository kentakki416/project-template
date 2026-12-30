import { NextRequest, NextResponse } from "next/server"

import { adminAuthRefreshResponseSchema } from "@repo/api-schema"

import { env } from "@/env"
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_COOKIE_OPTIONS,
  isAccessTokenExpiringSoon,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE_OPTIONS,
} from "@/libs/auth-cookies"
import { REDIRECT_PARAM, resolveSafeRedirectPath } from "@/libs/safe-redirect"

const DEV_ONLY_PUBLIC_PATHS = process.env.NODE_ENV !== "production"
  ? ["/api/dev/login"]
  : []

const SIGN_IN_PATH = "/signin"

/**
 * サインインしていなくても開けるパス。サインイン画面のほかは token の更新もしない（callback・signout・dev login は自分で cookie を
 * 書き換えるので、proxy が先に更新すると、書き換える前の古い refresh token を無効にしてしまう）
 */
const PUBLIC_PATHS = [
  SIGN_IN_PATH,
  "/api/auth/callback/google",
  "/api/auth/signout",
  "/demo/signin",
  "/demo/signup",
  ...DEV_ONLY_PUBLIC_PATHS,
]

/**
 * pathname が prefix そのものか、その下のパス（`/` で区切った先）なら true を返す。prefix が "/signin" なら "/signin/x" は true、"/signin-foo" は false
 */
const isPathUnderPrefix = (pathname: string, prefix: string): boolean =>
  pathname === prefix || pathname.startsWith(`${prefix}/`)

/**
 * token の更新を打ち切るまでの時間。api が応答しないときに、画面の描画を長く止めないため
 */
const REFRESH_TIMEOUT_MS = 5_000

type RefreshResult =
  | { accessToken: string; refreshToken: string; status: "refreshed" }
  | { status: "unauthorized" }
  | { status: "failed" }

/**
 * refresh token で api の /api/admin/auth/refresh を呼び、新しい access token と refresh token を返す。
 * api の 401（refresh token が無効・使用済み、admin が消された）は unauthorized、ほかの失敗（api の障害・タイムアウト）は failed を返す
 */
const requestTokenRefresh = async (refreshToken: string): Promise<RefreshResult> => {
  try {
    const res = await fetch(`${env.API_URL}/api/admin/auth/refresh`, {
      body: JSON.stringify({ refresh_token: refreshToken }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
      signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
    })
    if (res.status === 401) return { status: "unauthorized" }
    if (!res.ok) return { status: "failed" }
    const json = adminAuthRefreshResponseSchema.parse(await res.json())
    return { accessToken: json.access_token, refreshToken: json.refresh_token, status: "refreshed" }
  } catch {
    return { status: "failed" }
  }
}

/**
 * サインイン画面へ、今のパスとクエリを戻り先（`?redirect=`）に付けて redirect する応答を返す
 */
const redirectToSignIn = (req: NextRequest): NextResponse => {
  const url = new URL(SIGN_IN_PATH, req.url)
  url.searchParams.set(REDIRECT_PARAM, resolveSafeRedirectPath(`${req.nextUrl.pathname}${req.nextUrl.search}`))
  return NextResponse.redirect(url)
}

/**
 * リクエストごとに、access token の期限が近ければ（または無ければ）refresh token で更新し、新しい token をレスポンスの cookie と
 * このリクエストの Cookie ヘッダーに書く。PUBLIC_PATHS のほかで使える token が無ければサインイン画面へ redirect し、サインイン画面のほかの PUBLIC_PATHS は何もせずに通す
 */
export const proxy = async (req: NextRequest) => {
  const { pathname } = req.nextUrl
  const isPublicPath = PUBLIC_PATHS.some(publicPath => isPathUnderPrefix(pathname, publicPath))
  // サインイン画面でも更新する。api の一時的な障害でサインイン画面に送られた後、開き直せば元の画面に戻れるように
  if (isPublicPath && pathname !== SIGN_IN_PATH) {
    return NextResponse.next()
  }

  const accessToken = req.cookies.get(ACCESS_TOKEN_COOKIE)?.value
  if (accessToken !== undefined && !isAccessTokenExpiringSoon(accessToken)) {
    return NextResponse.next()
  }

  const refreshToken = req.cookies.get(REFRESH_TOKEN_COOKIE)?.value
  if (refreshToken === undefined) {
    return isPublicPath ? NextResponse.next() : redirectToSignIn(req)
  }

  // token の更新はここでだけ行う。Server Component の中では cookie を書けないが、ここならレスポンスの cookie と
  // 同じリクエストの Cookie ヘッダーを書き換えて、その画面の Server Component に新しい access token を渡せるため
  const refreshResult = await requestTokenRefresh(refreshToken)

  if (refreshResult.status === "refreshed") {
    req.cookies.set(ACCESS_TOKEN_COOKIE, refreshResult.accessToken)
    req.cookies.set(REFRESH_TOKEN_COOKIE, refreshResult.refreshToken)
    const res = NextResponse.next({ request: { headers: req.headers } })
    res.cookies.set(ACCESS_TOKEN_COOKIE, refreshResult.accessToken, ACCESS_TOKEN_COOKIE_OPTIONS)
    res.cookies.set(REFRESH_TOKEN_COOKIE, refreshResult.refreshToken, REFRESH_TOKEN_COOKIE_OPTIONS)
    return res
  }

  if (isPublicPath) {
    return NextResponse.next()
  }

  // 401 は同時に来た別のリクエストが先に更新したためかもしれず、cookie を消すとそのリクエストが付けた新しい cookie まで消えるので、消さずにサインイン画面に送る。
  // failed で access token も無いときも、通すと画面の api の呼び出しが 401 になって apiClient が cookie を消すので、サインイン画面に送る
  if (refreshResult.status === "unauthorized" || accessToken === undefined) {
    return redirectToSignIn(req)
  }

  // failed でも access token が残っている（期限が近いだけ）なら、そのまま通す
  return NextResponse.next()
}

export const config = {
  /**
   * public/ の画像（/images/...）と favicon はサインインの前にも読めるように除外する
   */
  matcher: ["/((?!_next/static|_next/image|favicon.svg|images/).*)"],
}
