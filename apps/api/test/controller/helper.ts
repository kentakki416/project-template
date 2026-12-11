import express from "express"

import { admins, users } from "@repo/db"
import { Admin, User } from "@repo/domain"

import { generateAdminAccessToken } from "../../src/lib/admin-jwt"
import { generateAccessToken } from "../../src/lib/jwt"
import { authMiddleware } from "../../src/middleware/auth"
import { unhandledExceptionHandler } from "../../src/middleware/unhandled-exception-handler"
import { mountAdminApi } from "../../src/routes/admin-router"

import { testDb } from "./setup"

/**
 * JSON のボディを読み、一般ユーザーの認証（authMiddleware）を掛けたテスト用の Express の app を作る
 */
export const createTestApp = (): express.Express => {
  const app = express()
  app.use(express.json())
  app.use(authMiddleware)
  return app
}

/**
 * テスト用の app に unhandledExceptionHandler を登録し、Controller が投げた例外・スキーマ違反をレスポンスにする。
 * Express のエラーハンドラはルートの後に登録しないと届かないので、ルートを登録してから呼ぶ
 */
export const attachUnhandledExceptionHandler = (app: express.Express): void => {
  app.use(unhandledExceptionHandler)
}

/**
 * テスト用のユーザー（`users` テーブルの行）を、毎回変わる email で入れ、ユーザーとその access token を返す。overrides でアイコン・email・名前を上書きする
 */
export const createTestUser = async (overrides?: {
  avatarUrl?: string
  email?: string
  name?: string
}): Promise<{ token: string; user: User }> => {
  const [row] = await testDb
    .insert(users)
    .values({
      avatarUrl: overrides?.avatarUrl ?? "https://example.com/avatar.jpg",
      email: overrides?.email ?? `test-${Date.now()}@example.com`,
      name: overrides?.name ?? "Test User",
    })
    .returning()

  const user: User = {
    avatarUrl: row.avatarUrl,
    createdAt: row.createdAt,
    email: row.email,
    id: row.id,
    name: row.name,
    updatedAt: row.updatedAt,
  }

  const token = generateAccessToken(user.id)

  return { token, user }
}

/**
 * 一般ユーザーの認証を掛け、admin の router を adminAuthMiddleware 付きで mount し、unhandledExceptionHandler を登録したテスト用の Express の app を作る
 */
export const createAdminTestApp = (router: express.Router): express.Express => {
  const app = express()
  app.use(express.json())
  app.use(authMiddleware)
  mountAdminApi(app, router)
  app.use(unhandledExceptionHandler)
  return app
}

/**
 * テスト用の admin（`admins` テーブルの行）を、毎回変わる email で入れ、admin とその admin 用 access token を返す。overrides で email・名前を上書きする
 */
export const createTestAdmin = async (overrides?: {
  email?: string
  name?: string
}): Promise<{ admin: Admin; token: string }> => {
  const [row] = await testDb
    .insert(admins)
    .values({
      email: overrides?.email ?? `admin-${Date.now()}@example.com`,
      name: overrides?.name ?? "Test Admin",
    })
    .returning()

  const admin: Admin = {
    id: row.id,
    avatarUrl: row.avatarUrl,
    email: row.email,
    lastSignedInAt: row.lastSignedInAt,
    name: row.name,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }

  return { admin, token: generateAdminAccessToken(admin.id) }
}
