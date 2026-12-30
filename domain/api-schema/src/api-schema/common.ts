import { z } from "zod"

// 共通: エラーレスポンス

export const errorResponseSchema = z.object({
  error: z.string(),
  status_code: z.number(),
})

export type ErrorResponse = z.infer<typeof errorResponseSchema>

// 共通: 成功メッセージレスポンス

export const messageResponseSchema = z.object({
  message: z.string(),
})

export type MessageResponse = z.infer<typeof messageResponseSchema>

// 共通: カーソルベースページネーション

export const cursorPaginationQueryStringSchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).default(20),
})

export type CursorPaginationQueryString = z.infer<typeof cursorPaginationQueryStringSchema>

export const cursorPaginationMetaSchema = z.object({
  has_more: z.boolean(),
  next_cursor: z.number().nullable(),
})

export type CursorPaginationMeta = z.infer<typeof cursorPaginationMetaSchema>

/**
 * 要素のスキーマから、カーソルで次のページを取る一覧のレスポンスのスキーマ（data・has_more・next_cursor）を作る
 */
export const paginatedResponseSchema = <ItemSchema extends z.ZodTypeAny>(itemSchema: ItemSchema) =>
  z.object({
    data: z.array(itemSchema),
    has_more: z.boolean(),
    next_cursor: z.number().nullable(),
  })
