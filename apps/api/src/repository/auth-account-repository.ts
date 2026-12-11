import { AuthAccount, AuthProvider, User } from "@repo/domain"

import type { TransactionContext } from "./transaction"

export type AuthAccountWithUser = AuthAccount & { user: User }

export type CreateAuthAccountInput = Pick<AuthAccount, "provider" | "providerAccountId" | "userId">

export interface AuthAccountRepository {
  /**
   * ユーザーにログイン方法（provider とその provider でのアカウントの ID）を紐付けて auth_accounts テーブルに入れ、入れた行を返す。
   * tx を渡すとそのトランザクションで書く
   */
  create(data: CreateAuthAccountInput, tx?: TransactionContext): Promise<AuthAccount>
  /**
   * provider とその provider でのアカウントの ID が一致するログイン方法を、紐付いたユーザーと一緒に返す。無ければ null
   */
  findByProvider(
    provider: AuthProvider,
    providerAccountId: string
  ): Promise<AuthAccountWithUser | null>
  /**
   * ユーザーに紐付いたログイン方法を、紐付けた順に返す
   */
  findByUserId(userId: number): Promise<AuthAccount[]>
}
