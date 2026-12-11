import { AuthProvider, User } from "@repo/domain"

import type { TransactionContext } from "./transaction"

export type CreateUserInput = {
  avatarUrl?: string
  email?: string
  name?: string
}

/**
 * query は name / email の部分一致（大文字小文字を区別しない）。
 * createdFrom は以上、createdBefore は未満
 */
export type SearchUsersInput = {
  createdBefore?: Date
  createdFrom?: Date
  limit: number
  offset: number
  provider?: AuthProvider
  query?: string
}

export type UserWithProviders = User & {
  providers: AuthProvider[]
}

export type SearchUsersResult = {
  totalCount: number
  users: UserWithProviders[]
}

export interface UserRepository {
  /**
   * ユーザーを作り、作ったユーザーを返す。tx を渡すとそのトランザクションで書く
   */
  create(data: CreateUserInput, tx?: TransactionContext): Promise<User>
  /**
   * email が一致するユーザーを返す。居なければ null
   */
  findByEmail(email: string): Promise<User | null>
  /**
   * ID のユーザーを返す。居なければ null
   */
  findById(id: number): Promise<User | null>
  /**
   * 条件に合うユーザーを、登録の新しい順に offset から limit 件、ログイン方法と一緒に返す。条件に合う全体の件数も返す
   */
  search(input: SearchUsersInput): Promise<SearchUsersResult>
}
