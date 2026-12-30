import { NextRequest, NextResponse } from "next/server"

import { clearAccessTokenCookie, clearAuthCookies } from "@/libs/auth"

/**
 * admin の token の cookie を消してサインイン画面に送る。外のサイトのリンクから開かれたときは access token の cookie だけを消す
 */
export const GET = async (req: NextRequest) => {
  // refresh token の cookie まで消すと、外のサイトがリンクを踏ませるだけでログアウトさせられる。
  // access token の cookie は、残すとサインイン画面とトップの間で redirect が繰り返されるので消す
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    await clearAccessTokenCookie()
  } else {
    // cookie を消せばこの端末からは使われないので、api の logout で refresh token を無効にはしない
    await clearAuthCookies()
  }
  return NextResponse.redirect(new URL("/signin", req.url))
}
