"use server"

import { randomBytes } from "node:crypto"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { env } from "@/env"
import { OAUTH_STATE_COOKIE } from "@/libs/auth"

const isProduction = env.NODE_ENV === "production"

const STATE_COOKIE_MAX_AGE = 60 * 5

/**
 * Google のサインインを始める。state を作って cookie に保存し、Google の認可画面へ redirect する
 */
export const startGoogleOAuth = async () => {
  const state = randomBytes(16).toString("hex")
  const cookieStore = await cookies()
  // state は callback で照合して、CSRF を防ぐ
  cookieStore.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    maxAge: STATE_COOKIE_MAX_AGE,
    path: "/",
    // Google から callback へ戻る遷移は外のサイトから始まるので、strict だと cookie が送られない
    sameSite: "lax",
    secure: isProduction,
  })

  const params = new URLSearchParams({
    access_type: "offline",
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${env.NEXT_PUBLIC_APP_URL}/api/auth/callback/google`,
    response_type: "code",
    scope: "openid email profile",
    state,
  })
  redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`)
}
