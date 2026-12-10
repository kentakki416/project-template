import { AuthAccount, AuthProvider, User } from "@repo/domain"

import type { TransactionContext } from "./transaction"

export type AuthAccountWithUser = AuthAccount & { user: User }

export type CreateAuthAccountInput = Pick<AuthAccount, "provider" | "providerAccountId" | "userId">

export interface AuthAccountRepository {
  create(data: CreateAuthAccountInput, tx?: TransactionContext): Promise<AuthAccount>
  findByProvider(
    provider: AuthProvider,
    providerAccountId: string
  ): Promise<AuthAccountWithUser | null>
  findByUserId(userId: number): Promise<AuthAccount[]>
}
