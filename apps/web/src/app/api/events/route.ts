import { NextRequest, NextResponse } from "next/server"

import { createEventRequestSchema } from "@repo/api-schema"

import { eventApi } from "@/features/event/event.api"

/**
 * ブラウザから行動イベントを受け取り、Express API へ中継する BFF。受け付けた数（accepted）を返し、本文が不正なときと api が失敗したときは 204 を返す。
 * ブラウザは Express を直接叩けないため（認証 cookie は httpOnly で
 * apiClient 側でのみ扱う）、この Route Handler を経由する。
 */
export const POST = async (req: NextRequest) => {
  const parsed = createEventRequestSchema.safeParse(await req.json().catch(() => null))
  /**
   * **失敗しても 204 を返す。** 分析イベントの送信失敗をブラウザ側で
   * リトライさせる意味がなく、エラーを返すと sendBeacon のログが汚れるだけ。
   * 未ログイン時は Express が 401 を返し、apiClient はサインアウトへの redirect を投げるが、
   * ここでは握りつぶして 204 に丸める（匿名ユーザーは追跡しない方針なので想定内。
   * sendBeacon に redirect を返さない）。
   */
  if (!parsed.success) {
    return new NextResponse(null, { status: 204 })
  }

  try {
    const { accepted } = await eventApi.create(parsed.data)
    return NextResponse.json({ accepted })
  } catch {
    return new NextResponse(null, { status: 204 })
  }
}
