/**
 * サービス層が呼び出し元に返す「業務エラー」の型
 * 例外 (throw) ではなく、戻り値として返すことで呼び出し側が型安全に扱える
 */
export type ApiError = {
  /**
   * HTTP ステータスコード（4xx 系）
   */
  statusCode: number
  type: ApiErrorType
  /**
   * ユーザー向けのエラーメッセージ
   */
  message: string
}

export type ApiErrorType =
  | "BAD_REQUEST"
  | "CONFLICT"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "UNAUTHORIZED"

/**
 * `ok: false` で返すのは業務エラーだけ。DB 障害などの予期しないエラーは例外として throw する
 */
export type Result<T> =
  | { ok: true; value: T }
  | { error: ApiError; ok: false }

/**
 * 成功の Result（value を持つ）を作る
 */
export const ok = <T>(value: T): Result<T> => ({ ok: true, value })

/**
 * 業務エラーの Result（error を持つ）を作る
 */
export const err = <T = never>(error: ApiError): Result<T> => ({ error, ok: false })

/**
 * リクエストの内容が正しくない業務エラー（400 BAD_REQUEST）を作る
 */
export const badRequestError = (message: string): ApiError => ({
  message,
  statusCode: 400,
  type: "BAD_REQUEST",
})

/**
 * 対象が見つからない業務エラー（404 NOT_FOUND）を作る
 */
export const notFoundError = (message: string): ApiError => ({
  message,
  statusCode: 404,
  type: "NOT_FOUND",
})

/**
 * 今の状態と食い違う業務エラー（409 CONFLICT）を作る
 */
export const conflictError = (message: string): ApiError => ({
  message,
  statusCode: 409,
  type: "CONFLICT",
})

/**
 * 認証されていない業務エラー（401 UNAUTHORIZED）を作る
 */
export const unauthorizedError = (message: string): ApiError => ({
  message,
  statusCode: 401,
  type: "UNAUTHORIZED",
})

/**
 * 権限の無い業務エラー（403 FORBIDDEN）を作る
 */
export const forbiddenError = (message: string): ApiError => ({
  message,
  statusCode: 403,
  type: "FORBIDDEN",
})
