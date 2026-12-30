import type { Request, Response } from "express"

import { ErrorResponse } from "@repo/api-schema"
import { ApiError } from "@repo/errors"
import { logger } from "@repo/logger"

/**
 * 業務エラーを warn のログ（method・path・status code・type）に残し、エラーの status code と message をレスポンスで返す
 */
export const sendError = (req: Request, res: Response, error: ApiError) => {
  logger.warn("API business error", {
    method: req.method,
    path: req.path,
    statusCode: error.statusCode,
    type: error.type,
  })
  const errorResponse: ErrorResponse = {
    error: error.message,
    status_code: error.statusCode,
  }
  return res.status(error.statusCode).json(errorResponse)
}
