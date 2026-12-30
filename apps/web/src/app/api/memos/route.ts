import { NextRequest, NextResponse } from "next/server"

import { memoApi } from "@/features/memo/memo.api"

/**
 * メモの一覧を api から取り、title か body に検索の言葉（`?q=`）を含むメモだけを返す（大文字と小文字は区別しない）。空なら全件を返す
 */
export const GET = async (req: NextRequest) => {
  const searchQuery = req.nextUrl.searchParams.get("q")?.toLowerCase().trim() ?? ""
  const { memos } = await memoApi.getList()

  // api に検索が無いので、全件を取ってからここで絞り込む。メモが増えると毎回全件を運ぶことになるので、そのときは api で絞る
  const matchedMemos = searchQuery
    ? memos.filter(
      (m) => m.title.toLowerCase().includes(searchQuery) || m.body.toLowerCase().includes(searchQuery)
    )
    : memos

  return NextResponse.json({ memos: matchedMemos })
}