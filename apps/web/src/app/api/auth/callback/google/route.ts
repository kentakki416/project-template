import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

import { authGoogleResponseSchema } from "@repo/api-schema"

import { env } from "@/env"
import { OAUTH_STATE_COOKIE, setAuthCookies } from "@/libs/auth"

const API_BASE_URL = env.API_URL

/**
 * Google のサインインから戻ったリクエストを受け、cookie の state と照合してから code を api で検証し、返ってきた access token と refresh token を cookie に保存してトップに送る。
 * Google での拒否・パラメータの不足・state の不一致・api の失敗は、理由を `?error=` に付けてサインイン画面に送る
 */
export const GET = async (req: NextRequest) => {
  const url = new URL(req.url)
  const code = url.searchParams.get("code")
  const state = url.searchParams.get("state")
  const errorParam = url.searchParams.get("error")

  if (errorParam) {
    return NextResponse.redirect(new URL("/sign-in?error=oauth_denied", req.url))
  }

  if (!code || !state) {
    return NextResponse.redirect(new URL("/sign-in?error=invalid_request", req.url))
  }

  const cookieStore = await cookies()
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE)?.value
  cookieStore.delete(OAUTH_STATE_COOKIE)

  if (!expectedState || expectedState !== state) {
    return NextResponse.redirect(new URL("/sign-in?error=state_mismatch", req.url))
  }

  const apiRes = await fetch(`${API_BASE_URL}/api/auth/google`, {
    body: JSON.stringify({
      code,
      redirect_uri: `${env.NEXT_PUBLIC_APP_URL}/api/auth/callback/google`,
    }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  })

  if (!apiRes.ok) {
    return NextResponse.redirect(new URL("/sign-in?error=auth_failed", req.url))
  }

  const json = authGoogleResponseSchema.parse(await apiRes.json())
  await setAuthCookies(json.access_token, json.refresh_token)

  return NextResponse.redirect(new URL("/", req.url))
}
