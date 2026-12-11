import "server-only"

import { CreateMemoRequest, CreateMemoResponse, createMemoResponseSchema, getMemoListResponseSchema, GetMemoResponse, getMemoResponseSchema, UpdateMemoRequest, UpdateMemoResponse, updateMemoResponseSchema, type GetMemoListResponse } from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

export const memoApi = {
  /**
   * メモの一覧を api から取得し、スキーマで検証して返す
   */
  getList: async (): Promise<GetMemoListResponse> => {
    const raw = await apiClient.get("/api/memo")
    return getMemoListResponseSchema.parse(raw)
  },

  /**
   * id のメモを api から取得し、スキーマで検証して返す。無ければ api が 404 を返し、ApiClientError を投げる
   */
  getDetail: async (id: number): Promise<GetMemoResponse> => {
    const raw = await apiClient.get(`/api/memo/${id}`)
    return getMemoResponseSchema.parse(raw)
  },

  /**
   * メモ（input）を api で作り、作ったメモを返す
   */
  create: async (input: CreateMemoRequest): Promise<CreateMemoResponse> => {
    const raw = await apiClient.post("/api/memo", input)
    return createMemoResponseSchema.parse(raw)
  },

  /**
   * id のメモを input の内容に api で書き換え、更新後のメモを返す
   */
  update: async (id: number, input: UpdateMemoRequest): Promise<UpdateMemoResponse> => {
    const raw = await apiClient.put(`/api/memo/${id}`, input)
    return updateMemoResponseSchema.parse(raw)
  },

  /**
   * id のメモを api で削除する
   */
  delete: async (id: number): Promise<void> => {
    await apiClient.delete(`/api/memo/${id}`)
  }
}