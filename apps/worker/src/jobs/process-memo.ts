import { logger } from "@repo/logger"
import type { JobProcessor, ProcessMemoJobData } from "@repo/queue"

import type { MemoRepository } from "../repository"

export type ProcessMemoRepo = {
  memoRepository: MemoRepository
}

/**
 * memo を ID で読み、ログに出すだけのサンプルのジョブの処理を作る。memo が無ければ warn を出して終える。
 * 読み取りしかしないので、再実行されても結果は変わらない
 */
export const processMemo = (
  repo: ProcessMemoRepo,
): JobProcessor<ProcessMemoJobData> =>
  async (message) => {
    const memo = await repo.memoRepository.findById(message.data.memoId)
    if (!memo) {
      logger.warn("processMemo: memo not found", {
        jobId: message.id,
        memoId: message.data.memoId,
      })
      return
    }
    logger.info("processMemo: processed", {
      jobId: message.id,
      memoId: memo.id,
      title: memo.title,
    })
  }
