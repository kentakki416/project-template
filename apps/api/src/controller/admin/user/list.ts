import { Request, Response } from "express"

import { getAdminUserListQueryStringSchema, getAdminUserListResponseSchema } from "@repo/api-schema"

import { parseRequest, parseResponse } from "../../../lib/parse-schema"
import { sendError } from "../../../lib/send-error"
import { UserRepository } from "../../../repository"
import * as service from "../../../service"

export class AdminUserListController {
  constructor(private _userRepository: UserRepository) {}

  /**
   * admin が見るユーザーの一覧を、名前・email の部分一致・ログイン方法・登録日の範囲で絞り、ページに区切って全体の件数と合わせて返す。ユーザーごとにログイン方法も載せる
   */
  public async execute(req: Request, res: Response) {
    const query = parseRequest(getAdminUserListQueryStringSchema, req.query)

    const result = await service.user.searchUsers(
      {
        createdBefore: query.created_before ? new Date(query.created_before) : undefined,
        createdFrom: query.created_from ? new Date(query.created_from) : undefined,
        page: query.page,
        perPage: query.per_page,
        provider: query.provider,
        query: query.q,
      },
      { userRepository: this._userRepository },
    )

    if (!result.ok) {
      return sendError(req, res, result.error)
    }

    const response = parseResponse(getAdminUserListResponseSchema, {
      page: query.page,
      per_page: query.per_page,
      total_count: result.value.totalCount,
      users: result.value.users.map((user) => ({
        id: user.id,
        avatar_url: user.avatarUrl,
        email: user.email,
        name: user.name,
        providers: user.providers,
        created_at: user.createdAt.toISOString(),
      })),
    })

    return res.status(200).json(response)
  }
}
