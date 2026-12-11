import "server-only"

import { redirect } from "next/navigation"

import { env } from "@/env"

import { getAccessToken } from "./auth"

const API_BASE_URL = env.API_URL

const SIGN_OUT_PATH = "/api/auth/signout"

/**
 * status とボディを保持するので、呼び出し側が元の status をそのまま返せる
 */
export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly body?: unknown,
  ) {
    super(`API error: ${status}`)
    this.name = "ApiClientError"
  }
}

/**
 * api へのリクエストの header を作る。cookie に access token があれば Authorization（Bearer）を付け、Content-Type を JSON にし、extra で上書きする
 */
const buildHeaders = async (extra?: HeadersInit): Promise<HeadersInit> => {
  const accessToken = await getAccessToken()
  return {
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    "Content-Type": "application/json",
    ...extra,
  }
}

/**
 * cookie の access token を付けて api の path にリクエストし、レスポンスを返す。access token の更新（refresh）はしない。
 * 401 なら cookie を消す Route Handler（SIGN_OUT_PATH）に redirect し、それ以外の失敗は ApiClientError を投げる。
 *
 * redirect は例外（NEXT_REDIRECT）で実現しているので、呼び出し側の try/catch が握りつぶすと遷移しない。
 * 認証必須の API の呼び出しを try/catch で囲むときは、catch の先頭で unstable_rethrow する。
 */
const requestApi = async (path: string, init: RequestInit): Promise<Response> => {
  /**
   * access token の更新は proxy が画面の描画の前に済ませている
   */
  const headers = await buildHeaders(init.headers)
  const res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  /**
   * 401（proxy で更新した後でも弾かれた = 鍵の作り直しなどで access token が無効）は、cookie を消す Route Handler に送る。
   * cookie を消さずにサインイン画面へ送ると、サインイン画面が「有効な access の cookie がある」と見てトップに戻し、往復が止まらなくなる
   */
  if (res.status === 401) {
    redirect(SIGN_OUT_PATH)
  }
  if (!res.ok) {
    const body = await res.json().catch(() => undefined)
    throw new ApiClientError(res.status, body)
  }
  return res
}

/**
 * 「ブラウザから Express を直接叩かない」原則の実体。cookies() に依存するため
 * Server Component / Server Action / Route Handler からのみ使う。
 *
 * 戻り値は検証せずに unknown で返すので、`@repo/api-schema` のスキーマで parse して使う。
 */
export const apiClient = {
  /**
   * api の path に DELETE を送り、レスポンスの本文を検証せずに返す
   */
  delete: async (path: string): Promise<unknown> => {
    const res = await requestApi(path, { method: "DELETE" })
    return res.json()
  },
  /**
   * api の path に GET を送り、レスポンスの本文を検証せずに返す
   */
  get: async (path: string): Promise<unknown> => {
    const res = await requestApi(path, { method: "GET" })
    return res.json()
  },
  /**
   * api の path に body を JSON にして POST し、レスポンスの本文を検証せずに返す
   */
  post: async (path: string, body: unknown): Promise<unknown> => {
    const res = await requestApi(path, { body: JSON.stringify(body), method: "POST" })
    return res.json()
  },
  /**
   * api の path に body を JSON にして PUT し、レスポンスの本文を検証せずに返す
   */
  put: async (path: string, body: unknown): Promise<unknown> => {
    const res = await requestApi(path, { body: JSON.stringify(body), method: "PUT" })
    return res.json()
  },
}
