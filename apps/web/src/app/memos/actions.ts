"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { createMemoRequestSchema, updateMemoRequestSchema } from "@repo/api-schema"

import { memoApi } from "@/features/memo/memo.api"

export type MemoFormState = {
  errors?: { title?: string[], body?: string[] }
  message?: string
}

/**
 * メモを作る Server Action。フォームの title と body を検証し、不正なら項目ごとのエラーを返す。api での作成に失敗したら知らせの文を返し、
 * 成功したらメモ一覧を取り直させて一覧へ移る
 */
export const createMemoAction = async (
  _prev: MemoFormState,
  formData: FormData,
): Promise<MemoFormState> => {
  const parsed = createMemoRequestSchema.safeParse({
    body: formData.get("body"),
    title: formData.get("title")
  })

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors }
  }

  try {
    await memoApi.create(parsed.data)
  } catch {
    return { message: "作成に失敗しました。時間をおいて再度お試しください。" }
  }

  revalidatePath("/memos")
  /**
   * redirect は例外（NEXT_REDIRECT）を投げて遷移するので、try/catch の外で呼ぶ
   */
  redirect("/memos")
}

/**
 * id のメモを更新する Server Action。フォームの title と body を検証し、不正なら項目ごとのエラーを返す。api での更新に失敗したら知らせの文を返し、
 * 成功したら一覧と詳細を取り直させて詳細へ移る
 */
export const updateMemoAction = async (
  id: number,
  _prev: MemoFormState,
  formData: FormData
): Promise<MemoFormState> => {
  const parsed = updateMemoRequestSchema.safeParse({
    body: formData.get("body"),
    title: formData.get("title")
  })

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors }
  }

  try {
    await memoApi.update(id, parsed.data)
  } catch {
    return { message: "更新に失敗しました。時間をおいて再度お試しください" }
  }

  revalidatePath("/memos")
  revalidatePath(`/memos/${id}`)
  redirect(`/memos/${id}`)
}

/**
 * id のメモを api で削除し、メモ一覧を取り直させて一覧へ移る Server Action
 */
export const deleteMemoAction = async (id: number): Promise<void> => {
  await memoApi.delete(id)
  revalidatePath("/memos")
  redirect("/memos")
}