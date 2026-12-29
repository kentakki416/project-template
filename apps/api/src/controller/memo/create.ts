import { Response } from "express"

import { createMemoRequestSchema, createMemoResponseSchema } from "@repo/api-schema"

import { parseRequest, parseResponse } from "../../lib/parse-schema"
import { sendError } from "../../lib/send-error"
import { AuthRequest } from "../../middleware/auth"
import * as service from "../../service"

export class MemoCreateController {
  constructor(
    private _repo: service.memo.MemoRepo,
    private _deps: Omit<service.memo.EventDeps, "userId">,
  ) {}

  /**
   * メモを作り、作ったメモを 201 で返す。ログイン中なら memo_created のイベントを記録する
   */
  public async execute(req: AuthRequest, res: Response) {
    const data = parseRequest(createMemoRequestSchema, req.body)

    const result = await service.memo.createMemo(
      data, this._repo,
      { ...this._deps, userId: req.userId },
    )

    if (!result.ok) {
      return sendError(req, res, result.error)
    }

    const response = parseResponse(createMemoResponseSchema, {
      body: result.value.body,
      created_at: result.value.createdAt.toISOString(),
      id: result.value.id,
      title: result.value.title,
      updated_at: result.value.updatedAt.toISOString(),
    })
    return res.status(201).json(response)
  }
}
