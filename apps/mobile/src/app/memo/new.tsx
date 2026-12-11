import { useRouter } from "expo-router"

import MemoForm from "@/components/features/memo/MemoForm"
import { memoApi } from "@/features/memo/memo.api"
import { useMemoStore } from "@/features/memo/memo.store"

/**
 * メモを作る画面。空のフォームを出し、保存で api に送る
 */
export default function MemoNewScreen() {
  const router = useRouter()
  const addStoreMemo = useMemoStore((state) => state.addStoreMemo)

  /**
   * タイトルと本文でメモを api で作り、store に足して前の画面に戻る。失敗したらアラートで知らせる
   */
  const createMemo = async (title: string, body: string) => {
    try {
      const memo = await memoApi.create(title, body)
      addStoreMemo(memo)
      router.back()
    } catch (err) {
      alert(err)
    }
  }

  return (
    <MemoForm onSave={createMemo} />
  )
}
