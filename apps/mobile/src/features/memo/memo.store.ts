import { create } from "zustand"

import { Memo } from "./memo.entity"

type MemoState = {
  memos: Memo[]
  isLoading: boolean
  addStoreMemo: (memo: Memo) => void
  deleteStoreMemo: (id: string) => void
  setStoreIsLoading: (isLoading: boolean) => void
  setStoreMemos: (memos: Memo[]) => void
  updateStoreMemo: (memo: Memo) => void
}

export const useMemoStore = create<MemoState>((set) => ({
  isLoading: false,
  memos: [],
  /**
   * memo を一覧の末尾に足す
   */
  addStoreMemo: (memo) => set((state) => ({ memos: [...state.memos, memo] })),
  /**
   * id のメモを一覧から消す
   */
  deleteStoreMemo: (id) => set((state) => ({
    memos: state.memos.filter((m) => m.id !== id),
  })),
  /**
   * 一覧の読み込み中かを書き換える
   */
  setStoreIsLoading: (isLoading) => set({ isLoading }),
  /**
   * 一覧を memos に入れ替える
   */
  setStoreMemos: (memos) => set({ memos }),
  /**
   * 一覧の同じ id のメモを memo に置き換える
   */
  updateStoreMemo: (memo) => set((state) => ({
    memos: state.memos.map((m) => (m.id === memo.id ? memo : m)),
  })),
}))
