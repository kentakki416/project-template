import { AuthProvider } from "./auth-provider"

/**
 * (provider, providerAccountId) で一意。
 * サインインの後は自前の JWT で認証してプロバイダの API を呼ばないので、プロバイダの access token・refresh token は持たない
 */
export type AuthAccount = {
  createdAt: Date
  id: number
  provider: AuthProvider
  providerAccountId: string
  updatedAt: Date
  userId: number
}
