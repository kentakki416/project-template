import "server-only"

import { redirect } from "next/navigation"

import { env } from "@/env"

import { getAccessToken } from "./auth"

const API_BASE_URL = env.API_URL

const SIGN_OUT_PATH = "/api/auth/signout"

/**
 * api が失敗のレスポンスを返したときに投げるエラー。status と本文を持つ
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
 * cookie の access token を付けて api の path にリクエストし、レスポンスを返す。401 なら cookie を消す Route Handler に redirect し（NEXT_REDIRECT の例外を投げる）、ほかの失敗では ApiClientError を投げる
 */
const requestApi = async (path: string, init: RequestInit): Promise<Response> => {
  // access token の更新は、proxy が画面の描画の前に済ませている
  const headers = await buildHeaders(init.headers)
  const res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  // cookie を消さずにサインイン画面へ送ると、サインイン画面が access token の cookie を見てトップに戻し、往復が止まらなくなる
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
 * cookie の access token を付けて api を呼ぶ client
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
