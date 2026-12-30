import { NextRequest, NextResponse } from "next/server"

import { createEventRequestSchema } from "@repo/api-schema"

import { eventApi } from "@/features/event/event.api"

/**
 * ブラウザから受け取った行動イベントを api に送り、api が受け付けた数（accepted）を返す。本文が不正なときと api が失敗したときは 204 を返す
 */
export const POST = async (req: NextRequest) => {
  const parsed = createEventRequestSchema.safeParse(await req.json().catch(() => null))
  // 分析のイベントはブラウザに送り直させる意味が無いので、失敗しても 204 を返す
  if (!parsed.success) {
    return new NextResponse(null, { status: 204 })
  }

  try {
    const { accepted } = await eventApi.create(parsed.data)
    return NextResponse.json({ accepted })
  } catch {
    // ログインしていないと apiClient が api の 401 で redirect の例外を投げるが、ログインしていない人の行動は記録しないので、redirect せずに 204 を返す
    return new NextResponse(null, { status: 204 })
  }
}
