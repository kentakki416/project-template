import { Response } from "express"

import { getUserResponseSchema } from "@repo/api-schema"
import { logger } from "@repo/logger"

import { parseResponse } from "../../lib/parse-schema"
import { sendError } from "../../lib/send-error"
import { AuthRequest } from "../../middleware/auth"
import { UserRepository } from "../../repository"
import * as service from "../../service"

export class UserGetController {
  constructor(private _userRepository: UserRepository) {}

  /**
   * ログイン中のユーザーのプロフィール（名前・email・アイコン・登録日時）を返す。ユーザーが居なければ 404 を返す
   */
  public async execute(req: AuthRequest, res: Response) {
    logger.info("UserGetController: Fetching authenticated user", {
      requestedUserId: req.userId,
    })

    const result = await service.user.getUserById(req.userId!, { userRepository: this._userRepository })

    if (!result.ok) {
      return sendError(req, res, result.error)
    }

    const response = parseResponse(getUserResponseSchema, {
      avatar_url: result.value.avatarUrl,
      created_at: result.value.createdAt.toISOString(),
      email: result.value.email,
      id: result.value.id,
      name: result.value.name,
    })

    return res.status(200).json(response)
  }
}
