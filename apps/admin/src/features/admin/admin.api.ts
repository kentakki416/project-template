import "server-only"

import { GetAdminMeResponse, getAdminMeResponseSchema } from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

export const adminApi = {
  /**
   * サインイン中の admin を api から取得し、スキーマで検証して返す
   */
  getMe: async (): Promise<GetAdminMeResponse> => {
    const raw = await apiClient.get("/api/admin/me")
    return getAdminMeResponseSchema.parse(raw)
  },
}
