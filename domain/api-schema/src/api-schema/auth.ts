import { z } from "zod"

// POST /api/auth/google - Google OAuth 認証コードの検証

/**
 * Google の認可で受け取った code と、認可のリクエストに使った redirect_uri
 */
export const authGoogleRequestSchema = z.object({
  code: z.string().min(1),
  redirect_uri: z.string().url(),
})

export type AuthGoogleRequest = z.infer<typeof authGoogleRequestSchema>

export const authGoogleResponseSchema = z.object({
  access_token: z.string(),
  is_new_user: z.boolean(),
  refresh_token: z.string(),
  user: z.object({
    avatar_url: z.string().nullable(),
    email: z.string().nullable(),
    id: z.number(),
    name: z.string().nullable(),
    created_at: z.string(),
  }),
})

export type AuthGoogleResponse = z.infer<typeof authGoogleResponseSchema>

// POST /api/auth/refresh - Access/Refresh Token のローテーション

export const authRefreshRequestSchema = z.object({
  refresh_token: z.string().min(1),
})

export type AuthRefreshRequest = z.infer<typeof authRefreshRequestSchema>

export const authRefreshResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
})

export type AuthRefreshResponse = z.infer<typeof authRefreshResponseSchema>

// POST /api/auth/dev-login - 開発環境専用ログイン

export const authDevLoginRequestSchema = z.object({
  email: z.string().email(),
})

export type AuthDevLoginRequest = z.infer<typeof authDevLoginRequestSchema>

/**
 * dev-login はユーザーを作らず is_new_user が常に false になるので、is_new_user は含めない
 */
export const authDevLoginResponseSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  user: z.object({
    avatar_url: z.string().nullable(),
    email: z.string().nullable(),
    id: z.number(),
    name: z.string().nullable(),
    created_at: z.string(),
  }),
})

export type AuthDevLoginResponse = z.infer<typeof authDevLoginResponseSchema>

// POST /api/auth/logout - Refresh Token を無効化

export const authLogoutRequestSchema = z.object({
  refresh_token: z.string().min(1),
})

export type AuthLogoutRequest = z.infer<typeof authLogoutRequestSchema>

export const authLogoutResponseSchema = z.object({
  message: z.literal("OK"),
})

export type AuthLogoutResponse = z.infer<typeof authLogoutResponseSchema>
