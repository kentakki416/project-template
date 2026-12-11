import axios from "axios"

import { env } from "@/env"

import { Memo } from "./memo.entity"

const client = axios.create({ baseURL: env.EXPO_PUBLIC_API_URL })

export const memoApi = {
  /**
   * メモの一覧を api から取得し、Memo にして返す
   */
  async getAll(): Promise<Memo[]> {
    const response = await client.get("/api/memo")
    return response.data.memos.map((memo: Memo) => new Memo(memo))
  },

  /**
   * タイトルと本文でメモを api で作り、作ったメモを返す
   */
  async create(title: string, body: string): Promise<Memo> {
    const response = await client.post("/api/memo", { title, body })
    return new Memo(response.data)
  },

  /**
   * id のメモのタイトルと本文を api で書き換え、更新後のメモを返す
   */
  async update(id: string, title: string, body: string): Promise<Memo> {
    const response = await client.put(`/api/memo/${id}`, { title, body })
    return new Memo(response.data)
  },

  /**
   * id のメモを api で削除する
   */
  async delete(id: string): Promise<void> {
    await client.delete(`/api/memo/${id}`)
    return
  }
}