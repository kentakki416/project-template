import { AuthAccount, AuthProvider, User } from "@repo/domain"
import { err, notFoundError, ok, Result } from "@repo/errors"
import { logger } from "@repo/logger"

import { AuthAccountRepository, SearchUsersResult, UserRepository } from "../repository"

export type UserRepo = { userRepository: UserRepository }

export type GetUserDetailRepo = {
  authAccountRepository: AuthAccountRepository
  userRepository: UserRepository
}

/**
 * ID のユーザーを返す。居なければ 404 の業務エラーを返す
 */
export const getUserById = async (
  userId: number,
  repo: UserRepo
): Promise<Result<User>> => {
  logger.debug("UserService: Fetching user by ID", {
    userId,
  })
  const user = await repo.userRepository.findById(userId)
  if (!user) {
    logger.debug("UserService: User not found", {
      userId,
    })
    return err(notFoundError("User not found"))
  }
  logger.debug("UserService: User found", {
    userId: user.id,
  })
  return ok(user)
}

/**
 * ユーザーを、名前・email の部分一致・ログイン方法・登録日の範囲で絞り、page（1 始まり）と perPage で区切って、全体の件数と合わせて返す。
 * 全件数を超えたページでは、users を空にして totalCount はそのまま返す（エラーにしない）
 */
export const searchUsers = async (
  input: {
    createdBefore?: Date
    createdFrom?: Date
    page: number
    perPage: number
    provider?: AuthProvider
    query?: string
  },
  repo: UserRepo
): Promise<Result<SearchUsersResult>> => {
  const result = await repo.userRepository.search({
    createdBefore: input.createdBefore,
    createdFrom: input.createdFrom,
    limit: input.perPage,
    offset: (input.page - 1) * input.perPage,
    provider: input.provider,
    query: input.query || undefined,
  })
  return ok(result)
}

/**
 * ユーザーと、そのユーザーに紐付いたログイン方法の一覧を返す。ユーザーが居なければ 404 の業務エラーを返す
 */
export const getUserDetail = async (
  userId: number,
  repo: GetUserDetailRepo
): Promise<Result<{ authAccounts: AuthAccount[]; user: User }>> => {
  const user = await repo.userRepository.findById(userId)
  if (!user) {
    logger.debug("UserService: User not found", { userId })
    return err(notFoundError("User not found"))
  }
  const authAccounts = await repo.authAccountRepository.findByUserId(userId)
  return ok({ authAccounts, user })
}
