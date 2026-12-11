import { useLocalSearchParams, useRouter } from "expo-router"

import MemoForm from "@/components/features/memo/MemoForm"
import { memoApi } from "@/features/memo/memo.api"
import { useMemoStore } from "@/features/memo/memo.store"

/**
 * メモを編集する画面。URL の id のメモを store から取ってフォームに入れ、保存で api に送る
 */
export default function MemoEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const memo = useMemoStore((state) => state.memos.find((m) => String(m.id) === id))

  const router = useRouter()

  const updateStoreMemo = useMemoStore((state) => state.updateStoreMemo)

  /**
   * メモのタイトルと本文を api で書き換え、store に反映して前の画面に戻る。失敗したらアラートで知らせる
   */
  const updateMemo = async (title: string, body: string) => {
    try {
      const updatedMemo = await memoApi.update(memo!.id, title, body)
      updateStoreMemo(updatedMemo)
      router.back()
    } catch (err) {
      alert(err)
    }
  }

  return (
    <MemoForm memo={memo} onSave={updateMemo} />
  )
}