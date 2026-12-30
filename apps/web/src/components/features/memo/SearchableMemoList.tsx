"use client"

import { useState } from "react"
import { useStore } from "zustand"

import type { GetMemoListResponse } from "@repo/api-schema"

import { MemoList } from "@/components/features/memo/MemoList"
import { MemoSearch } from "@/components/features/memo/MemoSearch"
import { createMemoStore, MemoStoreContext } from "@/features/memo/memo.store"

type Props = {
  initialMemos: GetMemoListResponse["memos"]
}

/**
 * 検索欄とメモの一覧。メモの検索の store を作って検索欄に渡し、一覧には store の検索の結果を出す。検索の結果はサーバーで取ったメモ（initialMemos）から始める
 */
export function SearchableMemoList({ initialMemos }: Props) {
  // zustand の useStore は、サーバーの描画と hydration では store を作ったときの値（getInitialState）を返すので、サーバーで取ったメモは作るときに渡す。
  // モジュールに 1 つだけ置いた store は、サーバーではリクエストの間で共有されるので、このコンポーネントごとに作る
  const [memoStore] = useState(() => createMemoStore(initialMemos))
  const results = useStore(memoStore, (s) => s.results)

  return (
    <MemoStoreContext value={memoStore}>
      <div className="space-y-4">
        <MemoSearch />
        <MemoList memos={results} />
      </div>
    </MemoStoreContext>
  )
}
