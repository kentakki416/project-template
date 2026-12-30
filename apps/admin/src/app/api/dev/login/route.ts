import { NextRequest, NextResponse } from "next/server"

import { adminAuthDevLoginResponseSchema } from "@repo/api-schema"

import { env } from "@/env"
import { setAuthCookies } from "@/libs/auth"

/**
 * packages/db/drizzle/seed.ts の admin と一致させる
 */
const DEV_ADMIN_EMAIL = "admin@dev.local"

/**
 * 開発用に、seed で入れた dev admin（DEV_ADMIN_EMAIL）で api の dev-login を呼び、access token と refresh token を cookie に保存してトップに送る。
 * production では 404 を返す
 */
export const GET = async (req: NextRequest) => {
  // production では proxy が公開のパスに含めず、api にも dev-login が無いが、どちらかの設定を誤っても開かないように、ここでも 404 を返す
  if (env.NODE_ENV === "production") {
    return new NextResponse("Not Found", { status: 404 })
  }

  const apiRes = await fetch(`${env.API_URL}/api/admin/auth/dev-login`, {
    body: JSON.stringify({ email: DEV_ADMIN_EMAIL }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  })

  if (!apiRes.ok) {
    const message = `dev-login failed (status=${apiRes.status}). Did you run \`pnpm --filter @repo/db db:seed\`?`
    return new NextResponse(message, { status: 500 })
  }

  const json = adminAuthDevLoginResponseSchema.parse(await apiRes.json())
  await setAuthCookies(json.access_token, json.refresh_token)

  return NextResponse.redirect(new URL("/", req.url))
}
