import { User } from "@repo/domain"
import { err, notFoundError, ok, Result, unauthorizedError } from "@repo/errors"
import type { EventTracker } from "@repo/events"
import { logger } from "@repo/logger"

import { type IGoogleOAuthClient } from "../client/google-oauth"
import {
  AuthAccountRepository,
  RefreshTokenRepository,
  type TransactionRunner,
  UserRepository,
} from "../repository"

export type IssuedTokens = {
  accessToken: string
  refreshToken: string
}

export type AuthenticateWithGoogleSuccess = IssuedTokens & {
  isNewUser: boolean
  user: User
}

export type TokenGenerators = {
  generateAccessToken: (userId: number) => string
  generateRefreshToken: (userId: number) => { jti: string; token: string }
}

export const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7

/**
 * access token と refresh token を発行し、refresh token の jti を持ち主の ID と有効期限（REFRESH_TTL_SECONDS）付きで保存して、2 つの token を返す
 */
export const issueTokens = async (
  userId: number,
  repo: { refreshTokenRepository: RefreshTokenRepository },
  deps: { tokenGenerators: TokenGenerators },
): Promise<IssuedTokens> => {
  const accessToken = deps.tokenGenerators.generateAccessToken(userId)
  const { jti, token: refreshToken } = deps.tokenGenerators.generateRefreshToken(userId)
  await repo.refreshTokenRepository.save(jti, userId, REFRESH_TTL_SECONDS)
  return { accessToken, refreshToken }
}

/**
 * Google の認可の code でユーザーを認証し、行動イベント `user_logged_in` を送出して、access token・refresh token を返す。
 * Google のアカウントが未登録なら、ユーザーとログイン方法（`auth_accounts` テーブルの行）を作り、isNewUser を true にする。
 * Google が code を拒んだとき（期限切れ・使用済み・不正な code）は 401 の業務エラーを返す
 */
export const authenticateWithGoogle = async (
  input: { code: string; redirectUri: string },
  repo: {
    authAccountRepository: AuthAccountRepository
    refreshTokenRepository: RefreshTokenRepository
    transactionRunner: TransactionRunner
    userRepository: UserRepository
  },
  deps: { eventTracker: EventTracker; googleOAuthClient: IGoogleOAuthClient; tokenGenerators: TokenGenerators }
): Promise<Result<AuthenticateWithGoogleSuccess>> => {
  logger.info("AuthService: Starting Google authentication")

  const googleUser = await deps.googleOAuthClient.getUserInfo(input.code, input.redirectUri)
  if (!googleUser) {
    logger.info("AuthService: Google rejected the authorization code")
    return err(unauthorizedError("Invalid authorization code"))
  }
  logger.debug("AuthService: Retrieved Google user info", {
    googleId: googleUser.id,
  })

  const existingAccount = await repo.authAccountRepository.findByProvider("google", googleUser.id)

  let user: User
  let isNewUser = false

  if (existingAccount) {
    logger.info("AuthService: Existing user found", { userId: existingAccount.user.id })
    user = existingAccount.user
  } else {
    isNewUser = true
    logger.info("AuthService: Creating new user")
    // ユーザーとログイン方法の片方だけが残らないように、1 つのトランザクションで作る
    user = await repo.transactionRunner.run(async (tx) => {
      const newUser = await repo.userRepository.create(
        {
          avatarUrl: googleUser.picture,
          email: googleUser.email,
          name: googleUser.name,
        },
        tx,
      )
      await repo.authAccountRepository.create(
        {
          provider: "google",
          providerAccountId: googleUser.id,
          userId: newUser.id,
        },
        tx,
      )
      return newUser
    })
    logger.info("AuthService: New user created", { userId: user.id })
  }

  const { accessToken, refreshToken } = await issueTokens(
    user.id,
    { refreshTokenRepository: repo.refreshTokenRepository },
    { tokenGenerators: deps.tokenGenerators },
  )

  logger.debug("AuthService: Tokens issued", { userId: user.id })

  deps.eventTracker.track({ name: "user_logged_in", properties: {}, source: "api", userId: user.id })

  return ok({
    accessToken,
    isNewUser,
    refreshToken,
    user,
  })
}

export type LoginAsDevUserSuccess = IssuedTokens & {
  user: User
}

/**
 * email のユーザーに OAuth を通さずにログインし、トークンとユーザーを返す。ユーザーが居なければ 404
 */
export const loginAsDevUser = async (
  input: { email: string },
  repo: { refreshTokenRepository: RefreshTokenRepository; userRepository: UserRepository },
  deps: { tokenGenerators: TokenGenerators }
): Promise<Result<LoginAsDevUserSuccess>> => {
  logger.debug("AuthService: dev-login attempt")

  const user = await repo.userRepository.findByEmail(input.email)
  if (!user) {
    return err(notFoundError("Dev user not found"))
  }

  const { accessToken, refreshToken } = await issueTokens(
    user.id,
    { refreshTokenRepository: repo.refreshTokenRepository },
    { tokenGenerators: deps.tokenGenerators },
  )

  logger.info("AuthService: dev-login success", { userId: user.id })

  return ok({ accessToken, refreshToken, user })
}

export type RefreshVerifier = (token: string) => { jti: string; userId: number } | null

/**
 * refresh token を検証し、使った token の記録を消して、新しい access token・refresh token に取り替えて返す。
 * 検証できない token と、記録が無い・持ち主が違う（失効した）token は 401 の業務エラーを返す
 */
export const refreshTokens = async (
  input: { refreshToken: string },
  repo: { refreshTokenRepository: RefreshTokenRepository },
  deps: { refreshVerifier: RefreshVerifier; tokenGenerators: TokenGenerators }
): Promise<Result<IssuedTokens>> => {
  logger.info("AuthService: Starting refresh token rotation")

  const payload = deps.refreshVerifier(input.refreshToken)
  if (!payload) {
    return err(unauthorizedError("Invalid refresh token"))
  }

  const userId = await repo.refreshTokenRepository.findUserId(payload.jti)
  if (userId === null || userId !== payload.userId) {
    return err(unauthorizedError("Refresh token has been revoked"))
  }

  await repo.refreshTokenRepository.delete(payload.jti)

  const { accessToken, refreshToken } = await issueTokens(
    userId,
    { refreshTokenRepository: repo.refreshTokenRepository },
    { tokenGenerators: deps.tokenGenerators },
  )

  logger.debug("AuthService: Tokens rotated", { userId })

  return ok({ accessToken, refreshToken })
}

/**
 * refresh token を失効させる。token が無効でも成功を返す
 */
export const logout = async (
  input: { refreshToken: string },
  repo: { refreshTokenRepository: RefreshTokenRepository },
  deps: { refreshVerifier: RefreshVerifier }
): Promise<Result<{ ok: true }>> => {
  logger.info("AuthService: Logout")

  const payload = deps.refreshVerifier(input.refreshToken)
  // 何度呼ばれても同じ結果になるように、refresh token を検証できなくてもエラーにしない
  if (!payload) {
    return ok({ ok: true })
  }
  await repo.refreshTokenRepository.delete(payload.jti)
  return ok({ ok: true })
}
