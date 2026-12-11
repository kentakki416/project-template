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

const DEV_ONLY_PUBLIC_PATHS = process.env.NODE_ENV !== "production"
  ? ["/api/dev/login"]
  : []

const PUBLIC_PATHS = [
  /**
   * memo はユーザー非依存で、Express 側も `/api/memo` を公開にしている
   */
  "/memos",
  "/api/memos",
  /**
   * リダイレクトすると sendBeacon がサインインページの HTML を受け取ってしまう
   */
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
 * pathname が登録したパスと同じか、その下（`/` の区切りで続くパス）かを返す。例（登録したパスが "/sign-in"）: "/sign-in" と "/sign-in/google" は true、
 * "/sign-in-foo" は false。単純な `pathname.startsWith` だと `/sign-in-foo` も通し、登録したページと意図しないパスが衝突しうるため、`/` の区切りで見る
 */
const matchesPathPrefix = (pathname: string, registeredPath: string): boolean =>
  pathname === registeredPath || pathname.startsWith(`${registeredPath}/`)

type RefreshResult =
  | { accessToken: string; refreshToken: string; status: "refreshed" }
  | { status: "unauthorized" }
  | { status: "failed" }

/**
 * api に refresh token を渡して、新しい access / refresh token を受け取る。
 * 401（refresh token が無効・使用済み）と、それ以外の失敗（api の障害など）を分けて返す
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
 * サインイン画面へ、今のパスを戻り先（`?redirect=`）に付けて redirect する応答を返す
 */
const redirectToSignIn = (req: NextRequest): NextResponse => {
  const signInUrl = new URL("/sign-in", req.url)
  signInUrl.searchParams.set("redirect", req.nextUrl.pathname)
  return NextResponse.redirect(signInUrl)
}

/**
 * リクエストごとに、access token の期限が近ければ（または無ければ）refresh token で更新し、新しい token をレスポンスの cookie と
 * このリクエストの Cookie ヘッダーに書く。公開パスは更新に失敗してもそのまま通し、それ以外で使える token が無ければサインイン画面へ redirect する
 */
export const proxy = async (req: NextRequest) => {
  const { pathname } = req.nextUrl
  const isPublicPath = PUBLIC_PATHS.some(publicPath => matchesPathPrefix(pathname, publicPath))
  const accessToken = req.cookies.get(ACCESS_TOKEN_COOKIE)?.value
  const refreshToken = req.cookies.get(REFRESH_TOKEN_COOKIE)?.value

  /**
   * 公開パスでも、refresh token があれば更新する（ログイン中のユーザーの行動イベントに userId を付けるため）
   */
  const shouldRefresh = refreshToken !== undefined
    && (accessToken === undefined || isAccessTokenExpiringSoon(accessToken))
    && !SKIP_REFRESH_PATHS.some(skipRefreshPath => matchesPathPrefix(pathname, skipRefreshPath))

  if (shouldRefresh) {
    /**
     * **更新（refresh）はここでだけ行う。** Server Component の中では cookie を書けないため、
     * api-client で refresh すると api 側だけ refresh token が作り直され、cookie は古いままになる。
     * ここなら、レスポンスに新しい cookie を付けると同時に、同じリクエストの Cookie ヘッダーも
     * 書き換えて先に渡せるので、その画面の Server Component が新しい access token で api を呼べる。
     */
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

    /**
     * 401 でも cookie は消さない。同時に来た別のリクエスト（画面の先読みなど）が先に更新に
     * 成功していると、この refresh token はもう使用済みになっている。ここで消すと、
     * 成功した側が付けた新しい cookie まで消える。サインイン画面は有効な access の cookie が
     * あればトップに戻す。
     *
     * api の障害など（failed）で access token も無いときも、cookie を消さずにサインイン画面に送る。
     * そのまま通すと画面の api 呼び出しが 401 になり、api-client が cookie を消してしまう
     * （一時的な障害でログアウトされる）。サインイン画面を開き直せば、もう一度更新を試みる。
     */
    if (refreshResult.status === "unauthorized" || accessToken === undefined) {
      return redirectToSignIn(req)
    }

    /**
     * failed で access token はまだ残っている（期限が近いだけ）ときは、そのまま通す
     */
    return NextResponse.next()
  }

  if (isPublicPath || accessToken !== undefined) {
    return NextResponse.next()
  }

  return redirectToSignIn(req)
}

export const config = {
  /**
   * public のファイルと `src/app/favicon.ico` は `/next.svg` のように `/` 直下の URL で配信され、パスの先頭では見分けられないので、拡張子で除外する。
   * public・`src/app/` に置くファイルの URL が、ここに無い拡張子で終わる（`src/app/robots.ts` の `/robots.txt` など）ときはその拡張子を、
   * 拡張子が無い（`src/app/opengraph-image.tsx` の `/opengraph-image` など）ときはそのパスを足す。足さないと、ログインしていないときに /sign-in へリダイレクトされる
   */
  matcher: [
    "/((?!_next/static|_next/image|.*\\.(?:avif|gif|ico|jpe?g|lottie|png|svg|webp)$).*)",
  ],
}
