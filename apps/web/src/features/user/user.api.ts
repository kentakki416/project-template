import "server-only"

import type { GetUserResponse } from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

export const userApi = {
  getMe: async (): Promise<GetUserResponse> =>
    apiClient.get<GetUserResponse>("/api/user"),
}
