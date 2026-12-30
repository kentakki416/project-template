import { NextRequest, NextResponse } from "next/server"

import { authDevLoginResponseSchema } from "@repo/api-schema"

import { env } from "@/env"
import { DEV_LOGIN_USER_EMAILS, DEV_LOGIN_USER_PARAM } from "@/features/auth/dev-login"
import { setAuthCookies } from "@/libs/auth"
import { REDIRECT_PARAM, resolveSafeRedirectPath } from "@/libs/safe-redirect"

const API_BASE_URL = env.API_URL

/**
 * 開発用に、`?as=alice` のように渡した DEV_LOGIN_USER_EMAILS のキーのユーザーで api の dev-login を呼び、access token と refresh token を cookie に保存して戻り先（`?redirect=`。無ければトップ）に送る。
 * production では 404 を返す
 */
export const GET = async (req: NextRequest) => {
  // production では proxy が公開のパスに含めず、api にも dev-login が無いが、どちらかの設定を誤っても開かないように、ここでも 404 を返す
  if (env.NODE_ENV === "production") {
    return new NextResponse("Not Found", { status: 404 })
  }

  const devUserName = req.nextUrl.searchParams.get(DEV_LOGIN_USER_PARAM)
  // `?as=toString` で Object.prototype のプロパティをメールアドレスとして送らないよう、in ではなく Object.hasOwn で確かめる
  if (!devUserName || !Object.hasOwn(DEV_LOGIN_USER_EMAILS, devUserName)) {
    const usage = `Usage: /api/dev/login?${DEV_LOGIN_USER_PARAM}=${Object.keys(DEV_LOGIN_USER_EMAILS).join("|")}`
    return new NextResponse(usage, { status: 400 })
  }

  const email = DEV_LOGIN_USER_EMAILS[devUserName]

  const apiRes = await fetch(`${API_BASE_URL}/api/auth/dev-login`, {
    body: JSON.stringify({ email }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  })

  if (!apiRes.ok) {
    const message = `dev-login failed (status=${apiRes.status}). Did you run \`pnpm --filter api db:seed\`?`
    return new NextResponse(message, { status: 500 })
  }

  const json = authDevLoginResponseSchema.parse(await apiRes.json())
  await setAuthCookies(json.access_token, json.refresh_token)

  return NextResponse.redirect(new URL(resolveSafeRedirectPath(req.nextUrl.searchParams.get(REDIRECT_PARAM)), req.url))
}
