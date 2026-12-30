"use client"

import { useEffect } from "react"

import type { GetMemoListResponse } from "@repo/api-schema"

import { MemoList } from "@/components/features/memo/MemoList"
import { MemoSearch } from "@/components/features/memo/MemoSearch"
import { useMemoStore } from "@/features/memo/memo.store"

type Props = {
  initialMemos: GetMemoListResponse["memos"]
}

/**
 * 検索欄とメモの一覧。一覧には store の検索結果を出し、表示した後に store の検索結果をサーバーで取ったメモ（initialMemos）にする
 */
export function SearchableMemoList({ initialMemos }: Props) {
  const results = useMemoStore((s) => s.results)
  const setStoreResults = useMemoStore((s) => s.setStoreResults)

  // 検索の結果が届くまでの間も、サーバーで取ったメモを一覧に出す
  useEffect(() => {
    setStoreResults(initialMemos)
  }, [initialMemos, setStoreResults])

  return (
    <div className="space-y-4">
      <MemoSearch />
      <MemoList memos={results} />
    </div>
  )
}
