import "server-only"

import { GetUserResponse, getUserResponseSchema } from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

export const userApi = {
  getMe: async (): Promise<GetUserResponse> => {
    const raw = await apiClient.get<unknown>("/api/user")
    return getUserResponseSchema.parse(raw)
  },
}
