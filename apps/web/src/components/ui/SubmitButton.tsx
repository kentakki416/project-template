"use client"

import type { ReactNode } from "react"
import { useFormStatus } from "react-dom"

type SubmitButtonProps = {
  children: ReactNode
}

/**
 * 囲んでいる form を送信するボタン。送信中は「送信中...」を出して押せなくする
 */
export function SubmitButton({ children }: SubmitButtonProps) {
  /**
   * pending は、このボタンを子孫に持つ form の送信中だけ true になる。form の外に置くと常に false
   */
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"
    >
      {pending ? "送信中..." : children}
    </button>
  )
}
