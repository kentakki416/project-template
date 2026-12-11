"use client"

import { useFormStatus } from "react-dom"

/**
 * メモの削除のボタン。押すと確認を出し、取り消したら送らない。送信中は「削除中…」を出して押せなくする
 */
function ConfirmButton() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending}
      onClick={(e) => { if (!confirm("このメモを削除しますか？")) e.preventDefault() }}
      className="rounded-lg border border-red-300 px-4 py-2 text-sm text-red-600 disabled:opacity-50">
      {pending ? "削除中…" : "削除"}
    </button>
  )
}

/**
 * メモを削除するフォーム。確認の付いた削除のボタンを置き、送ると action を呼ぶ
 */
export function DeleteMemoButton({ action }: { action: () => Promise<void> }) {
  return <form action={action}><ConfirmButton /></form>
}