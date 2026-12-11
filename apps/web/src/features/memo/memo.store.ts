import { create } from "zustand"

import type { GetMemoListResponse } from "@repo/api-schema"

type Memo = GetMemoListResponse["memos"][number]

type MemoSearchState = {
  isLoading: boolean
  query: string
  results: Memo[]
  setStoreIsLoading: (isLoading: boolean) => void
  setStoreQuery: (query: string) => void
  setStoreResults: (results: Memo[]) => void
}

export const useMemoStore = create<MemoSearchState>((set) => ({
  isLoading: false,
  query: "",
  results: [],
  /**
   * メモの検索の読み込み中かを書き換える
   */
  setStoreIsLoading: (isLoading) => set({ isLoading }),
  /**
   * メモの検索の言葉を書き換える
   */
  setStoreQuery: (query) => set({ query }),
  /**
   * メモの検索の結果を書き換える
   */
  setStoreResults: (results) => set({ results })
}))