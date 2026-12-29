import { Memo } from "@repo/domain"
import { err, notFoundError, ok, Result } from "@repo/errors"
import type { EventTracker } from "@repo/events"
import { logger } from "@repo/logger"

import { CreateMemoInput, MemoRepository, UpdateMemoInput } from "../repository"

/**
 * メモの操作のイベントを、ログインしているユーザー（event.userId がある）のときだけ送る
 */
const trackIfSignedIn = (
  deps: { eventTracker: EventTracker },
  event: { memoId: number; name: "memo_created" | "memo_deleted" | "memo_updated"; userId: number | undefined },
): void => {
  /**
   * 匿名ユーザーは追跡しない方針なので、未ログインなら記録しない
   */
  if (event.userId === undefined) return
  deps.eventTracker.track({
    name: event.name,
    properties: { memo_id: event.memoId },
    source: "api",
    userId: event.userId,
  })
}

/**
 * メモを全件、作った日時の新しい順に返す
 */
export const getAllMemos = async (
  repo: { memoRepository: MemoRepository }
): Promise<Result<Memo[]>> => {
  logger.debug("MemoService: Fetching all memos")
  const memos = await repo.memoRepository.findAll()
  logger.debug("MemoService: Memos fetched", { count: memos.length })
  return ok(memos)
}

/**
 * id のメモを返す。無ければ 404
 */
export const getMemoById = async (
  id: number,
  repo: { memoRepository: MemoRepository }
): Promise<Result<Memo>> => {
  logger.debug("MemoService: Fetching memo by ID", { id })
  const memo = await repo.memoRepository.findById(id)
  if (!memo) {
    logger.debug("MemoService: Memo not found", { id })
    return err(notFoundError("Memo not found"))
  }
  return ok(memo)
}

/**
 * メモを作って返し、ログインしていれば memo_created を送る
 */
export const createMemo = async (
  input: { data: CreateMemoInput; userId: number | undefined },
  repo: { memoRepository: MemoRepository },
  deps: { eventTracker: EventTracker }
): Promise<Result<Memo>> => {
  logger.debug("MemoService: Creating memo", { title: input.data.title })
  const memo = await repo.memoRepository.create(input.data)
  logger.debug("MemoService: Memo created", { id: memo.id })

  trackIfSignedIn(deps, { memoId: memo.id, name: "memo_created", userId: input.userId })

  return ok(memo)
}

/**
 * id のメモのタイトルと本文を書き換えて返し、ログインしていれば memo_updated を送る。無ければ 404
 */
export const updateMemo = async (
  input: { data: UpdateMemoInput; id: number; userId: number | undefined },
  repo: { memoRepository: MemoRepository },
  deps: { eventTracker: EventTracker }
): Promise<Result<Memo>> => {
  logger.debug("MemoService: Updating memo", { id: input.id })
  const existing = await repo.memoRepository.findById(input.id)
  if (!existing) {
    logger.debug("MemoService: Memo not found for update", { id: input.id })
    return err(notFoundError("Memo not found"))
  }
  const memo = await repo.memoRepository.update(input.id, input.data)
  logger.debug("MemoService: Memo updated", { id: memo.id })

  trackIfSignedIn(deps, { memoId: memo.id, name: "memo_updated", userId: input.userId })

  return ok(memo)
}

/**
 * id のメモを物理削除し、ログインしていれば memo_deleted を送る。無ければ 404
 */
export const deleteMemo = async (
  input: { id: number; userId: number | undefined },
  repo: { memoRepository: MemoRepository },
  deps: { eventTracker: EventTracker }
): Promise<Result<{ deleted: true }>> => {
  logger.debug("MemoService: Deleting memo", { id: input.id })
  const existing = await repo.memoRepository.findById(input.id)
  if (!existing) {
    logger.debug("MemoService: Memo not found for deletion", { id: input.id })
    return err(notFoundError("Memo not found"))
  }
  await repo.memoRepository.deleteById(input.id)
  logger.debug("MemoService: Memo deleted", { id: input.id })

  /**
   * 物理削除なので DB からは復元できない。ここで記録しないと永久に失われる
   */
  trackIfSignedIn(deps, { memoId: input.id, name: "memo_deleted", userId: input.userId })

  return ok({ deleted: true })
}
