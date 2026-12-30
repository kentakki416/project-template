import { create } from "zustand"

import { Memo } from "./memo.entity"

type MemoState = {
  memos: Memo[]
  isLoading: boolean
  /**
   * memo を一覧（memos）の末尾に足す
   */
  addStoreMemo: (memo: Memo) => void
  /**
   * id のメモを一覧から消す。同じ id が無ければ一覧は変わらない
   */
  deleteStoreMemo: (id: string) => void
  /**
   * 一覧を読み込み中か（isLoading）を書き換える
   */
  setStoreIsLoading: (isLoading: boolean) => void
  /**
   * 一覧を memos に入れ替える
   */
  setStoreMemos: (memos: Memo[]) => void
  /**
   * 一覧の中の memo と同じ id のメモを memo に置き換える。同じ id が無ければ一覧は変わらない
   */
  updateStoreMemo: (memo: Memo) => void
}

export const useMemoStore = create<MemoState>((set) => ({
  isLoading: false,
  memos: [],
  addStoreMemo: (memo) => set((state) => ({ memos: [...state.memos, memo] })),
  deleteStoreMemo: (id) => set((state) => ({
    memos: state.memos.filter((m) => m.id !== id),
  })),
  setStoreIsLoading: (isLoading) => set({ isLoading }),
  setStoreMemos: (memos) => set({ memos }),
  updateStoreMemo: (memo) => set((state) => ({
    memos: state.memos.map((m) => (m.id === memo.id ? memo : m)),
  })),
}))
