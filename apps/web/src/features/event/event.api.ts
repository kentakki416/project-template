import "server-only"

import { CreateEventRequest, CreateEventResponse, createEventResponseSchema } from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

export const eventApi = {
  /**
   * 行動イベント（body）を api に送って記録し、受け付けた数を返す
   */
  create: async (body: CreateEventRequest): Promise<CreateEventResponse> => {
    const raw = await apiClient.post("/api/events", body)
    return createEventResponseSchema.parse(raw)
  },
}
