/**
 * サインイン画面に失敗の理由を渡す、クエリの名前
 */
export const SIGN_IN_ERROR_PARAM = "error"

/**
 * サインイン画面の `?error=` の値と、画面に出す文言
 */
export const SIGN_IN_ERROR_MESSAGES = {
  auth_failed: "認証に失敗しました。もう一度お試しください。",
  invalid_request: "リクエストが不正です。",
  oauth_denied: "Google アカウントへのアクセスが拒否されました。",
  state_mismatch: "セッションが切れました。もう一度お試しください。",
} as const

export type SignInError = keyof typeof SIGN_IN_ERROR_MESSAGES
