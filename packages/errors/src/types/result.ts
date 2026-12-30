/**
 * `Result` の `ok: false` で返す業務エラー
 */
export type ApiError = {
  /**
   * HTTP ステータスコード（4xx 系）
   */
  statusCode: number
  type: ApiErrorType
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
