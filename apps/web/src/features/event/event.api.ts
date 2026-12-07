import "server-only"

import { CreateEventRequest, CreateEventResponse, createEventResponseSchema } from "@repo/api-schema"

import { apiClient } from "@/libs/api-client"

export const eventApi = {
  create: async (body: CreateEventRequest): Promise<CreateEventResponse> => {
    const raw = await apiClient.post<unknown>("/api/events", body)
    return createEventResponseSchema.parse(raw)
  },
}
