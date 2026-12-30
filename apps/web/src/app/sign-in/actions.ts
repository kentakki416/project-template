"use server"

import { randomBytes } from "node:crypto"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { env } from "@/env"
import { GOOGLE_REDIRECT_URI } from "@/libs/app-origin"
import { OAUTH_REDIRECT_COOKIE, OAUTH_STATE_COOKIE } from "@/libs/auth"
import { REDIRECT_PARAM, resolveSafeRedirectPath } from "@/libs/safe-redirect"

const isProduction = env.NODE_ENV === "production"

const OAUTH_COOKIE_MAX_AGE = 60 * 5

const OAUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  maxAge: OAUTH_COOKIE_MAX_AGE,
  path: "/",
  // Google から callback へ戻る遷移は外のサイトから始まるので、strict だと cookie が送られない
  sameSite: "lax",
  secure: isProduction,
} as const

/**
 * Google のサインインを始める。state とサインイン後の戻り先（フォームの redirect）を cookie に保存し、Google の認可画面へ redirect する
 */
export const startGoogleOAuth = async (formData: FormData) => {
  const state = randomBytes(16).toString("hex")
  const redirectValue = formData.get(REDIRECT_PARAM)

  const cookieStore = await cookies()
  // state は callback で照合して、CSRF を防ぐ
  cookieStore.set(OAUTH_STATE_COOKIE, state, OAUTH_COOKIE_OPTIONS)
  cookieStore.set(
    OAUTH_REDIRECT_COOKIE,
    resolveSafeRedirectPath(typeof redirectValue === "string" ? redirectValue : null),
    OAUTH_COOKIE_OPTIONS,
  )

  const params = new URLSearchParams({
    access_type: "offline",
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: "openid email profile",
    state,
  })
  redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`)
}
