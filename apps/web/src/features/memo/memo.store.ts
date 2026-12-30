import { createContext, useContext } from "react"
import { useStore } from "zustand"
import { createStore } from "zustand/vanilla"

import type { GetMemoListResponse } from "@repo/api-schema"

type Memo = GetMemoListResponse["memos"][number]

type MemoSearchState = {
  isLoading: boolean
  query: string
  results: Memo[]
  /**
   * 検索の結果を待っているか（isLoading）を書き換える
   */
  setStoreIsLoading: (isLoading: boolean) => void
  /**
   * 検索する言葉（query）を書き換える
   */
  setStoreQuery: (query: string) => void
  /**
   * 一覧に出す検索の結果（results）を、受け取ったメモに入れ替える
   */
  setStoreResults: (results: Memo[]) => void
}

/**
 * メモの検索の store を作る。検索の結果（results）は initialResults から始める
 */
export const createMemoStore = (initialResults: Memo[]) =>
  createStore<MemoSearchState>()((set) => ({
    isLoading: false,
    query: "",
    results: initialResults,
    setStoreIsLoading: (isLoading) => set({ isLoading }),
    setStoreQuery: (query) => set({ query }),
    setStoreResults: (results) => set({ results })
  }))

export const MemoStoreContext = createContext<ReturnType<typeof createMemoStore> | null>(null)

/**
 * MemoStoreContext で渡されたメモの検索の store から selector で選んだ値を返し、その値が変わると描き直す。
 * MemoStoreContext の中でなければ例外を投げる
 */
export const useMemoStore = <T>(selector: (state: MemoSearchState) => T): T => {
  const memoStore = useContext(MemoStoreContext)
  if (!memoStore) {
    throw new Error("useMemoStore must be used within MemoStoreContext")
  }
  return useStore(memoStore, selector)
}
