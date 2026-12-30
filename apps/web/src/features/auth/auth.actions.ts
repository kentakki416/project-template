"use server"

import { redirect } from "next/navigation"

import { clearAuthCookies, getRefreshToken } from "@/libs/auth"

import { authApi } from "./auth.api"

/**
 * api で refresh token を無効にしてから cookie を消し、サインイン画面に送る。api が失敗しても cookie は消す
 */
export const logoutAction = async () => {
  const refreshToken = await getRefreshToken()
  if (refreshToken) {
    try {
      await authApi.logout(refreshToken)
    } catch (error) {
      console.error("refresh token を無効にできませんでした", error)
    }
  }
  await clearAuthCookies()
  redirect("/sign-in")
}
