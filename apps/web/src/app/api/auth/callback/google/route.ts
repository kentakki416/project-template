import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

import { authGoogleResponseSchema } from "@repo/api-schema"

import { env } from "@/env"
import { SIGN_IN_ERROR_PARAM, SignInError } from "@/features/auth/sign-in-errors"
import { GOOGLE_REDIRECT_URI } from "@/libs/app-origin"
import { OAUTH_REDIRECT_COOKIE, OAUTH_STATE_COOKIE, setAuthCookies } from "@/libs/auth"
import { REDIRECT_PARAM, resolveSafeRedirectPath } from "@/libs/safe-redirect"

const API_BASE_URL = env.API_URL

/**
 * サインイン画面に、失敗の理由（`?error=`）と戻り先（`?redirect=`。/ なら付けない）を付けて redirect する応答を返す
 */
const redirectToSignInWithError = (req: NextRequest, error: SignInError, redirectTo: string): NextResponse => {
  const url = new URL("/sign-in", req.url)
  url.searchParams.set(SIGN_IN_ERROR_PARAM, error)
  // サインインし直した後に元の画面へ戻れるよう、戻り先も付ける
  if (redirectTo !== "/") url.searchParams.set(REDIRECT_PARAM, redirectTo)
  return NextResponse.redirect(url)
}

/**
 * Google のサインインから戻ったリクエストを受け、cookie の state と照合してから code を api で検証し、返ってきた access token と refresh token を cookie に保存して、サインインの前に開こうとしていた画面に送る。
 * Google での拒否・パラメータの不足・state の不一致・api の失敗は、理由を `?error=` に付けてサインイン画面に送る
 */
export const GET = async (req: NextRequest) => {
  const url = new URL(req.url)
  const code = url.searchParams.get("code")
  const state = url.searchParams.get("state")
  const errorParam = url.searchParams.get("error")

  const cookieStore = await cookies()
  const redirectTo = resolveSafeRedirectPath(cookieStore.get(OAUTH_REDIRECT_COOKIE)?.value)
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value
  cookieStore.delete(OAUTH_REDIRECT_COOKIE)
  cookieStore.delete(OAUTH_STATE_COOKIE)

  if (errorParam) {
    return redirectToSignInWithError(req, "oauth_denied", redirectTo)
  }

  if (!code || !state) {
    return redirectToSignInWithError(req, "invalid_request", redirectTo)
  }

  if (!expectedState || expectedState !== state) {
    return redirectToSignInWithError(req, "state_mismatch", redirectTo)
  }

  // api の障害（通信エラー・想定外の応答）でも素の 500 にせず、サインイン画面に戻す
  try {
    const apiRes = await fetch(`${API_BASE_URL}/api/auth/google`, {
      // Google は code を token に換えるときに、redirect_uri が認可のリクエストと完全に一致するかを確かめる
      body: JSON.stringify({ code, redirect_uri: GOOGLE_REDIRECT_URI }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    })

    if (!apiRes.ok) {
      return redirectToSignInWithError(req, "auth_failed", redirectTo)
    }

    const json = authGoogleResponseSchema.parse(await apiRes.json())
    await setAuthCookies(json.access_token, json.refresh_token)
  } catch (error) {
    console.error("Google のサインインの code を api で確かめられませんでした", error)
    return redirectToSignInWithError(req, "auth_failed", redirectTo)
  }

  return NextResponse.redirect(new URL(redirectTo, req.url))
}
