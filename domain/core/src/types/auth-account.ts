import { AuthProvider } from "./auth-provider"

/**
 * ユーザーのログイン方法 1 件（どの provider のどのアカウントでログインするか）
 */
export type AuthAccount = {
  createdAt: Date
  id: number
  provider: AuthProvider
  providerAccountId: string
  updatedAt: Date
  userId: number
}
