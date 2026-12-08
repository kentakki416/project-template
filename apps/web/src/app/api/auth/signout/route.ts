import { NextRequest, NextResponse } from "next/server"

import { clearAccessTokenCookie, clearAuthCookies } from "@/libs/auth"

/**
 * cookie を消してサインイン画面に送る。api-client が api に 401 を返されたときの行き先。
 *
 * Server Component の中では cookie を消せないので Route Handler にしている。
 * refresh token の無効化（api の logout）はしない。cookie を消せばこの端末からは使われず、cross-site のときは下の分岐で残して更新に使う
 */
export const GET = async (req: NextRequest) => {
  /**
   * 外のサイトのリンクから開かれた（cross-site）ときは access token の cookie だけを消す。
   * refresh token の cookie まで消すと、リンクを踏ませるだけでログアウトさせられる。
   * access token の cookie を残すと、サインイン画面がトップに戻して同じ 401 になり、redirect が繰り返される。
   * refresh token が有効なら、サインイン画面を開いたときに proxy が更新して、サインインした状態に戻る
   */
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    await clearAccessTokenCookie()
  } else {
    await clearAuthCookies()
  }
  return NextResponse.redirect(new URL("/sign-in", req.url))
}
