import "server-only"

import { GetUserResponse, getUserResponseSchema } from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

export const userApi = {
  /**
   * ログイン中のユーザーを api から取得し、スキーマで検証して返す
   */
  getMe: async (): Promise<GetUserResponse> => {
    const raw = await apiClient.get("/api/user")
    return getUserResponseSchema.parse(raw)
  },
}
