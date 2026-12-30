import { NextRequest, NextResponse } from "next/server"

import { authRefreshResponseSchema } from "@repo/api-schema"

import { env } from "@/env"
import {
  ACCESS_TOKEN_COOKIE,
  ACCESS_TOKEN_COOKIE_OPTIONS,
  isAccessTokenExpiringSoon,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE_OPTIONS,
} from "@/libs/auth"
import { REDIRECT_PARAM, resolveSafeRedirectPath } from "@/libs/safe-redirect"

const DEV_ONLY_PUBLIC_PATHS = process.env.NODE_ENV !== "production"
  ? ["/api/dev/login"]
  : []

const PUBLIC_PATHS = [
  // メモはユーザーごとに分かれておらず、api も /api/memo をログインなしで開ける
  "/memos",
  "/api/memos",
  // redirect すると sendBeacon にサインイン画面の HTML が返るので、ログインしていなくても Route Handler に通す
  "/api/events",
  "/sign-in",
  "/api/auth/callback/google",
  "/api/auth/signout",
  ...DEV_ONLY_PUBLIC_PATHS,
]

/**
 * token の更新をしないパス。どれも自分で cookie を書き換える（ログイン・ログアウト）ので、
 * proxy が先に更新すると、書き換える前の古い refresh token を無効にしてしまう
 */
const SKIP_REFRESH_PATHS = [
  "/api/auth/callback/google",
  "/api/auth/signout",
  ...DEV_ONLY_PUBLIC_PATHS,
]

/**
 * pathname が prefix そのものか、その下のパス（`/` で区切った先）なら true を返す。prefix が "/sign-in" なら "/sign-in/google" は true、"/sign-in-foo" は false
 */
const isPathUnderPrefix = (pathname: string, prefix: string): boolean =>
  pathname === prefix || pathname.startsWith(`${prefix}/`)

type RefreshResult =
  | { accessToken: string; refreshToken: string; status: "refreshed" }
  | { status: "unauthorized" }
  | { status: "failed" }

/**
 * refresh token で api の /api/auth/refresh を呼び、新しい access token と refresh token を返す。
 * api の 401（refresh token が無効・使用済み）は unauthorized、ほかの失敗（api の障害など）は failed を返す
 */
const requestTokenRefresh = async (refreshToken: string): Promise<RefreshResult> => {
  try {
    const res = await fetch(`${env.API_URL}/api/auth/refresh`, {
      body: JSON.stringify({ refresh_token: refreshToken }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    })
    if (res.status === 401) return { status: "unauthorized" }
    if (!res.ok) return { status: "failed" }
    const json = authRefreshResponseSchema.parse(await res.json())
    return { accessToken: json.access_token, refreshToken: json.refresh_token, status: "refreshed" }
  } catch {
    return { status: "failed" }
  }
}

/**
 * サインイン画面へ、今のパスとクエリを戻り先（`?redirect=`）に付けて redirect する応答を返す
 */
const redirectToSignIn = (req: NextRequest): NextResponse => {
  const signInUrl = new URL("/sign-in", req.url)
  signInUrl.searchParams.set(REDIRECT_PARAM, resolveSafeRedirectPath(`${req.nextUrl.pathname}${req.nextUrl.search}`))
  return NextResponse.redirect(signInUrl)
}

/**
 * リクエストごとに、access token の期限が近ければ（または無ければ）refresh token で更新し、新しい token をレスポンスの cookie と
 * このリクエストの Cookie ヘッダーに書く。公開パスは更新に失敗してもそのまま通し、それ以外で使える token が無ければサインイン画面へ redirect する
 */
export const proxy = async (req: NextRequest) => {
  const { pathname } = req.nextUrl
  const isPublicPath = PUBLIC_PATHS.some(publicPath => isPathUnderPrefix(pathname, publicPath))
  const accessToken = req.cookies.get(ACCESS_TOKEN_COOKIE)?.value
  const refreshToken = req.cookies.get(REFRESH_TOKEN_COOKIE)?.value

  // 公開パスでも、refresh token があれば更新する（ログイン中のユーザーの行動イベントに userId を付けるため）
  const shouldRefresh = refreshToken !== undefined
    && (accessToken === undefined || isAccessTokenExpiringSoon(accessToken))
    && !SKIP_REFRESH_PATHS.some(skipRefreshPath => isPathUnderPrefix(pathname, skipRefreshPath))

  if (shouldRefresh) {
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

  if (isPublicPath || accessToken !== undefined) {
    return NextResponse.next()
  }

  return redirectToSignIn(req)
}

export const config = {
  /**
   * public と `src/app/` のファイルは `/next.svg` のように `/` 直下の URL で配られ、パスの先頭では見分けられないので、拡張子で外す。
   * ここに無い拡張子（`/robots.txt` など）や拡張子の無い URL（`/opengraph-image` など）のファイルを置くときは、それも足さないとログインしていないときに /sign-in へ redirect される
   */
  matcher: [
    "/((?!_next/static|_next/image|.*\\.(?:avif|gif|ico|jpe?g|lottie|png|svg|webp)$).*)",
  ],
}
