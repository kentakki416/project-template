import "server-only"

import {
  GetAdminUserListQueryString,
  GetAdminUserListResponse,
  getAdminUserListResponseSchema,
  GetAdminUserResponse,
  getAdminUserResponseSchema,
} from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

import { buildAdminUserListSearchParams } from "./user-list-params"

export const userApi = {
  /**
   * id のユーザーを api から取得し、スキーマで検証して返す。ユーザーが無ければ api が 404 を返し、apiClient が ApiClientError を投げる
   */
  getDetail: async (id: number): Promise<GetAdminUserResponse> => {
    const raw = await apiClient.get(`/api/admin/users/${id}`)
    return getAdminUserResponseSchema.parse(raw)
  },

  /**
   * 検索・絞り込み・ページングの条件（query）でユーザーの一覧を api から取得し、スキーマで検証して返す
   */
  getList: async (query: GetAdminUserListQueryString): Promise<GetAdminUserListResponse> => {
    const raw = await apiClient.get(`/api/admin/users?${buildAdminUserListSearchParams(query)}`)
    return getAdminUserListResponseSchema.parse(raw)
  },
}
