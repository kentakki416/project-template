import { createJobConsumer, type JobConsumer, PROCESS_MEMO_QUEUE_NAME, type QueueConnection } from "@repo/queue"

import { processMemo } from "../jobs/process-memo"
import type { MemoRepository } from "../repository"

export type StartProcessMemoWorkerArgs = {
  concurrency: number
  memoRepository: MemoRepository
  queueConnection: QueueConnection
}

/**
 * process-memo の queue のジョブを、concurrency 件まで同時に処理する worker を、queueConnection の実装で起動し、consumer を返す
 */
export const startProcessMemoWorker = (
  args: StartProcessMemoWorkerArgs,
): JobConsumer =>
  createJobConsumer({
    ...args.queueConnection,
    concurrency: args.concurrency,
    processor: processMemo({ memoRepository: args.memoRepository }),
    queueName: PROCESS_MEMO_QUEUE_NAME,
  })
