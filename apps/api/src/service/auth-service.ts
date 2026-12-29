import { User } from "@repo/domain"
import { err, notFoundError, ok, Result, unauthorizedError } from "@repo/errors"
import type { EventTracker } from "@repo/events"
import { logger } from "@repo/logger"

import { type IGoogleOAuthClient, GoogleUserInfo } from "../client/google-oauth"
import {
  AuthAccountRepository,
  RefreshTokenRepository,
  type TransactionRunner,
  UserRepository,
} from "../repository"

export type AuthenticateWithGoogleSuccess = {
  accessToken: string
  isNewUser: boolean
  refreshToken: string
  user: User
}

export type AuthenticateWithGoogleRepo = {
  authAccountRepository: AuthAccountRepository
  refreshTokenRepository: RefreshTokenRepository
  transactionRunner: TransactionRunner
  userRepository: UserRepository
}

export type TokenGenerators = {
  generateAccessToken: (userId: number) => string
  generateRefreshToken: (userId: number) => { jti: string; token: string }
}

export type AuthenticateWithGoogleDeps = {
  eventTracker: EventTracker
  googleAuthClient: IGoogleOAuthClient
  tokenGenerators: TokenGenerators
}

export const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7

/**
 * Google の認可の code でユーザーを認証し、access token・refresh token を発行して返す。Google のアカウントが未登録なら、
 * ユーザーとログイン方法（`auth_accounts` テーブルの行）を 1 つのトランザクションで作り、isNewUser を true にする。
 * ログインできたら、行動イベント `user_logged_in` を送出する
 */
export const authenticateWithGoogle = async (
  input: { code: string; redirectUri: string },
  repo: AuthenticateWithGoogleRepo,
  deps: AuthenticateWithGoogleDeps
): Promise<Result<AuthenticateWithGoogleSuccess>> => {
  logger.info("AuthService: Starting Google authentication")

  const googleUser: GoogleUserInfo = await deps.googleAuthClient.getUserInfo(input.code, input.redirectUri)
  /**
   * email (PII) はログに残さず、突合に必要な googleId のみ出力する。
   */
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
    /**
     * User と AuthAccount を 1 トランザクションで作成。どちらか片方だけが残る不整合を防ぐ。
     */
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

  const accessToken = deps.tokenGenerators.generateAccessToken(user.id)
  const { jti, token: refreshToken } = deps.tokenGenerators.generateRefreshToken(user.id)
  await repo.refreshTokenRepository.save(jti, user.id, REFRESH_TTL_SECONDS)

  logger.debug("AuthService: Tokens issued", { userId: user.id })

  deps.eventTracker.track({ name: "user_logged_in", properties: {}, source: "api", userId: user.id })

  return ok({
    accessToken,
    isNewUser,
    refreshToken,
    user,
  })
}

export type LoginAsDevUserSuccess = {
  accessToken: string
  refreshToken: string
  user: User
}

export type LoginAsDevUserRepo = {
  refreshTokenRepository: RefreshTokenRepository
  userRepository: UserRepository
}

/**
 * email のユーザーに OAuth を通さずにログインし、トークンとユーザーを返す。ユーザーが居なければ 404
 */
export const loginAsDevUser = async (
  input: { email: string },
  repo: LoginAsDevUserRepo,
  deps: { tokenGenerators: TokenGenerators }
): Promise<Result<LoginAsDevUserSuccess>> => {
  /**
   * dev-login は dev 専用（seed 済みテストユーザー）だが、email を既定の info
   * レベルには残さず debug に下げる。
   */
  logger.debug("AuthService: dev-login attempt", { email: input.email })

  const user = await repo.userRepository.findByEmail(input.email)
  if (!user) {
    return err(notFoundError("Dev user not found"))
  }

  const accessToken = deps.tokenGenerators.generateAccessToken(user.id)
  const { jti, token: refreshToken } = deps.tokenGenerators.generateRefreshToken(user.id)
  await repo.refreshTokenRepository.save(jti, user.id, REFRESH_TTL_SECONDS)

  logger.info("AuthService: dev-login success", { userId: user.id })

  return ok({ accessToken, refreshToken, user })
}

export type RefreshTokensSuccess = {
  accessToken: string
  refreshToken: string
}

export type RefreshVerifier = (token: string) => { jti: string; userId: number } | null

export type RefreshTokenRepo = { refreshTokenRepository: RefreshTokenRepository }

export type RefreshTokensDeps = {
  refreshVerifier: RefreshVerifier
  tokenGenerators: TokenGenerators
}

/**
 * refresh token を検証し、使った token の記録を消して、新しい access token・refresh token に取り替えて返す。
 * 検証できない token と、記録が無い・持ち主が違う（失効した）token は 401 の業務エラーを返す
 */
export const refreshTokens = async (
  input: { refreshToken: string },
  repo: RefreshTokenRepo,
  deps: RefreshTokensDeps
): Promise<Result<RefreshTokensSuccess>> => {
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

  const accessToken = deps.tokenGenerators.generateAccessToken(userId)
  const { jti, token: refreshToken } = deps.tokenGenerators.generateRefreshToken(userId)
  await repo.refreshTokenRepository.save(jti, userId, REFRESH_TTL_SECONDS)

  logger.debug("AuthService: Tokens rotated", { userId })

  return ok({ accessToken, refreshToken })
}

/**
 * refresh token を失効させる。token が無効でも成功を返す
 */
export const logout = async (
  input: { refreshToken: string },
  repo: RefreshTokenRepo,
  deps: { refreshVerifier: RefreshVerifier }
): Promise<Result<{ ok: true }>> => {
  logger.info("AuthService: Logout")

  const payload = deps.refreshVerifier(input.refreshToken)
  /**
   * 何度呼ばれても同じ結果になるように、Refresh Token の検証に失敗してもエラーにしない
   */
  if (!payload) {
    return ok({ ok: true })
  }
  await repo.refreshTokenRepository.delete(payload.jti)
  return ok({ ok: true })
}
