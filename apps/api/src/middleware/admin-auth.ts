import { NextFunction, Request, Response } from "express"

import { ErrorResponse } from "@repo/api-schema"
import { logContext } from "@repo/logger"

import { ADMIN_PUBLIC_PATHS } from "../const"
import { verifyAdminAccessToken } from "../lib/admin-jwt"

export interface AdminAuthRequest extends Request {
  /**
   * ADMIN_PUBLIC_PATHS に無いパスでは、adminAuthMiddleware を通った時点で必ずある
   */
  adminId?: number
}

/**
 * admin の認証を通さずに受け付けるパス（ADMIN_PUBLIC_PATHS）かを判定する。大文字小文字と末尾の `/` は区別せず、
 * 下の階層（`/auth/google/x`）は公開パスとして扱わない
 */
const isAdminPublicPath = (path: string): boolean => {
  /**
   * Express 5 の Router も大文字小文字と末尾の `/` を区別せずにルートへ届けるので、そろえてから比べる
   */
  const normalizedPath = path.toLowerCase().replace(/\/$/, "")
  return ADMIN_PUBLIC_PATHS.some(p => p.toLowerCase() === normalizedPath)
}

/**
 * admin の API へのリクエストを、Authorization の Bearer の admin 用 access token で認証する。ADMIN_PUBLIC_PATHS のパスはそのまま通し、
 * token が無い・検証できないときは 401 を返す。通ったら req.adminId に adminId を入れ、以降のログに adminId を付ける
 */
export const adminAuthMiddleware = (req: AdminAuthRequest, res: Response, next: NextFunction) => {
  /**
   * ここでの req.path は mount からの相対パス（/auth/google など）
   */
  if (isAdminPublicPath(req.path)) {
    return next()
  }

  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith("Bearer ")) {
    const errorResponse: ErrorResponse = { error: "No token provided", status_code: 401 }
    return res.status(401).json(errorResponse)
  }

  const payload = verifyAdminAccessToken(authHeader.substring(7))
  if (!payload) {
    const errorResponse: ErrorResponse = { error: "Invalid or expired token", status_code: 401 }
    return res.status(401).json(errorResponse)
  }

  req.adminId = payload.adminId
  /**
   * requestLogger は全体に掛かっていて、ここより先に動く（userId しか積めない）。
   * 以降のログに adminId が付くよう、今のログのコンテキストに足して続きを動かす
   */
  return logContext.run({ ...logContext.getStore(), adminId: payload.adminId }, () => next())
}
