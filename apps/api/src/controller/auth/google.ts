import { Request, Response } from "express"

import { authGoogleRequestSchema, authGoogleResponseSchema } from "@repo/api-schema"
import { logger } from "@repo/logger"

import { generateAccessToken, generateRefreshToken } from "../../lib/jwt"
import { parseRequest, parseResponse } from "../../lib/parse-schema"
import { sendError } from "../../lib/send-error"
import * as service from "../../service"

export class AuthGoogleController {
  constructor(
    private _repo: service.auth.AuthenticateWithGoogleRepo,
    private _deps: Omit<service.auth.AuthenticateWithGoogleDeps, "tokenGenerators">,
  ) {}

  /**
   * Google の認可コードでログインし、access token・refresh token とユーザーの情報を返す。初めての Google アカウントならユーザーを作る（is_new_user が true）。
   * ログインできたら user_logged_in のイベントを記録する
   */
  public async execute(req: Request, res: Response) {
    logger.info("AuthGoogleController: Verifying Google authorization code")

    const { code, redirect_uri: redirectUri } = parseRequest(authGoogleRequestSchema, req.body)

    const result = await service.auth.authenticateWithGoogle(
      { code, redirectUri },
      this._repo,
      { ...this._deps, tokenGenerators: { generateAccessToken, generateRefreshToken } },
    )

    if (!result.ok) {
      return sendError(req, res, result.error)
    }

    const { accessToken, isNewUser, refreshToken, user } = result.value

    const response = parseResponse(authGoogleResponseSchema, {
      access_token: accessToken,
      is_new_user: isNewUser,
      refresh_token: refreshToken,
      user: {
        avatar_url: user.avatarUrl,
        created_at: user.createdAt.toISOString(),
        email: user.email,
        id: user.id,
        name: user.name,
      },
    })

    return res.status(200).json(response)
  }
}
