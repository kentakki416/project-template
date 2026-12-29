import { Admin, normalizeEmail } from "@repo/domain"
import { err, forbiddenError, notFoundError, ok, Result, unauthorizedError } from "@repo/errors"
import { logger } from "@repo/logger"

import { type IGoogleOAuthClient } from "../client/google-oauth"
import { AdminRepository, RefreshTokenRepository } from "../repository"

import {
  REFRESH_TTL_SECONDS,
  refreshTokens,
  type RefreshTokensSuccess,
  type RefreshVerifier,
  type TokenGenerators,
} from "./auth-service"

export type AuthenticateAdminSuccess = {
  accessToken: string
  admin: Admin
  refreshToken: string
}

const DEV_ADMIN_EMAIL_DOMAIN = "@dev.local"

/**
 * admin の access token と refresh token を発行し、refresh token の jti を有効期限（REFRESH_TTL_SECONDS）付きで保存する
 */
const issueAdminTokens = async (
  adminId: number,
  repo: { refreshTokenRepository: RefreshTokenRepository },
  deps: { tokenGenerators: TokenGenerators },
): Promise<{ accessToken: string; refreshToken: string }> => {
  const accessToken = deps.tokenGenerators.generateAccessToken(adminId)
  const { jti, token: refreshToken } = deps.tokenGenerators.generateRefreshToken(adminId)
  await repo.refreshTokenRepository.save(jti, adminId, REFRESH_TTL_SECONDS)
  return { accessToken, refreshToken }
}

/**
 * Google の認可の code で admin を認証し、ログインの日時と Google のプロフィール（名前・画像）を記録して、トークンと admin を返す。
 * Google でメールが確認されていない、または email が `admins` テーブルに無ければ 403 を返す
 */
export const authenticateAdminWithGoogle = async (
  input: { code: string; redirectUri: string },
  repo: { adminRepository: AdminRepository; refreshTokenRepository: RefreshTokenRepository },
  deps: { googleOAuthClient: IGoogleOAuthClient; tokenGenerators: TokenGenerators },
): Promise<Result<AuthenticateAdminSuccess>> => {
  logger.info("AdminAuthService: Starting Google authentication")

  const googleUser = await deps.googleOAuthClient.getUserInfo(input.code, input.redirectUri)
  if (!googleUser.emailVerified) {
    /**
     * email は PII なのでログに出さず、googleId だけを出す
     */
    logger.info("AdminAuthService: Google email is not verified", { googleId: googleUser.id })
    return err(forbiddenError("Google email is not verified"))
  }

  const admin = await repo.adminRepository.findByEmail(normalizeEmail(googleUser.email))
  /**
   * admin は事前登録制（admin:create コマンドで作る）なので、ここでは admins の行を作らない
   */
  if (!admin) {
    /**
     * email は PII なのでログに出さない
     */
    logger.info("AdminAuthService: Google account is not an admin", { googleId: googleUser.id })
    return err(forbiddenError("Not an admin"))
  }

  const signedInAdmin = await repo.adminRepository.recordSignIn(admin.id, {
    profile: { avatarUrl: googleUser.picture ?? null, name: googleUser.name },
    signedInAt: new Date(),
  })
  const tokens = await issueAdminTokens(
    admin.id,
    { refreshTokenRepository: repo.refreshTokenRepository },
    { tokenGenerators: deps.tokenGenerators },
  )

  logger.info("AdminAuthService: Admin signed in", { adminId: admin.id })

  return ok({ ...tokens, admin: signedInAdmin })
}

/**
 * email のドメインが @dev.local の admin に Google を通さずにログインし、ログインの日時を記録して、トークンと admin を返す。
 * email が @dev.local で終わらないか、`admins` テーブルに無ければ 404
 */
export const loginAsDevAdmin = async (
  input: { email: string },
  repo: { adminRepository: AdminRepository; refreshTokenRepository: RefreshTokenRepository },
  deps: { tokenGenerators: TokenGenerators },
): Promise<Result<AuthenticateAdminSuccess>> => {
  logger.debug("AdminAuthService: dev-login attempt")

  const email = normalizeEmail(input.email)
  /**
   * production 以外でも、admin:create で登録した実在の admin には、Google を通さずになれないようにする
   */
  if (!email.endsWith(DEV_ADMIN_EMAIL_DOMAIN)) {
    return err(notFoundError("Dev admin not found"))
  }

  const admin = await repo.adminRepository.findByEmail(email)
  if (!admin) {
    return err(notFoundError("Dev admin not found"))
  }

  const signedInAdmin = await repo.adminRepository.recordSignIn(admin.id, { signedInAt: new Date() })
  const tokens = await issueAdminTokens(
    admin.id,
    { refreshTokenRepository: repo.refreshTokenRepository },
    { tokenGenerators: deps.tokenGenerators },
  )

  logger.info("AdminAuthService: dev-login success", { adminId: admin.id })

  return ok({ ...tokens, admin: signedInAdmin })
}

/**
 * admin の refresh token を、新しい access token・refresh token に取り替えて返す。token を検証できないか失効していれば 401 を返す。
 * token の admin が `admins` テーブルに居なければ、その refresh token の記録を消して 401 を返す
 */
export const refreshAdminTokens = async (
  input: { refreshToken: string },
  repo: { adminRepository: AdminRepository; refreshTokenRepository: RefreshTokenRepository },
  deps: { refreshVerifier: RefreshVerifier; tokenGenerators: TokenGenerators },
): Promise<Result<RefreshTokensSuccess>> => {
  const payload = deps.refreshVerifier(input.refreshToken)
  /**
   * admins から消した admin が refresh のたびに期限を延ばして使い続けられないように、refreshTokens の前に admin が admins にいるかを確かめる
   */
  if (payload && !(await repo.adminRepository.findById(payload.userId))) {
    logger.info("AdminAuthService: Admin no longer exists", { adminId: payload.userId })
    await repo.refreshTokenRepository.delete(payload.jti)
    return err(unauthorizedError("Admin no longer exists"))
  }
  return refreshTokens(input, { refreshTokenRepository: repo.refreshTokenRepository }, deps)
}
