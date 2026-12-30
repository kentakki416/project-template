import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { DEV_LOGIN_USER_EMAILS, DEV_LOGIN_USER_PARAM } from "@/features/auth/dev-login"
import { SIGN_IN_ERROR_MESSAGES, SIGN_IN_ERROR_PARAM, SignInError } from "@/features/auth/sign-in-errors"
import { getAccessToken, isAccessTokenExpiringSoon } from "@/libs/auth"
import { REDIRECT_PARAM, resolveSafeRedirectPath } from "@/libs/safe-redirect"

import { startGoogleOAuth } from "./actions"

export const metadata: Metadata = {
  title: "サインイン",
}

const isProduction = process.env.NODE_ENV === "production"

type Props = {
  searchParams: Promise<Partial<Record<typeof REDIRECT_PARAM | typeof SIGN_IN_ERROR_PARAM, string>>>
}

/**
 * サインイン画面。失敗の理由（`?error=` があれば）と Google でサインインするボタン、production でなければ開発用のログインのリンクを表示し、
 * 期限の近くない access token の cookie があれば、画面を出さずに戻り先（`?redirect=`）に送る
 */
export default async function SignInPage({ searchParams }: Props) {
  const params = await searchParams
  const error = params[SIGN_IN_ERROR_PARAM]
  const redirectPath = resolveSafeRedirectPath(params[REDIRECT_PARAM])

  // proxy の更新が同時に来た別のリクエストに先を越されて失敗しても、新しい cookie はそのリクエストで届いているので、使える access token があれば元の画面に戻す
  const accessToken = await getAccessToken()
  if (accessToken && !isAccessTokenExpiringSoon(accessToken)) {
    redirect(redirectPath)
  }

  // `?error=__proto__` で Object.prototype のプロパティを取り出して描画で落ちないよう、Object.hasOwn で確かめてから引く
  const errorMessage = error
    ? Object.hasOwn(SIGN_IN_ERROR_MESSAGES, error)
      ? SIGN_IN_ERROR_MESSAGES[error as SignInError]
      : "エラーが発生しました。"
    : null

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">サインイン</h1>
          <p className="text-sm text-gray-500">アカウントに接続して始めましょう</p>
        </div>

        {errorMessage && (
          <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage}
          </div>
        )}

        <form action={startGoogleOAuth}>
          <input name={REDIRECT_PARAM} type="hidden" value={redirectPath} />
          <button
            className="w-full rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50"
            type="submit"
          >
            Google でサインイン
          </button>
        </form>

        {!isProduction && (
          <div className="space-y-2 border-t border-dashed border-gray-200 pt-4">
            <p className="text-center text-xs font-medium text-gray-500">
              Dev Login (NODE_ENV !== &quot;production&quot;)
            </p>
            <div className="flex gap-2">
              {/* Route Handler（cookie を書いて戻り先に送る）なので、先読みされる Link ではなく a にする */}
              {Object.keys(DEV_LOGIN_USER_EMAILS).map((user) => (
                <a
                  className="flex-1 rounded border border-amber-300 bg-amber-50 px-4 py-2 text-center text-sm font-medium text-amber-900 hover:bg-amber-100"
                  href={`/api/dev/login?${new URLSearchParams({ [DEV_LOGIN_USER_PARAM]: user, [REDIRECT_PARAM]: redirectPath })}`}
                  key={user}
                >
                  Login as {user}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
