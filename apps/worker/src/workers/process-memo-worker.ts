import { createJobConsumer, type JobConsumer, PROCESS_MEMO_QUEUE_NAME, type QueueConnection } from "@repo/queue"

import { processMemo } from "../jobs/process-memo"
import type { MemoRepository } from "../repository"

/**
 * process-memo の queue のジョブを、concurrency 件まで同時に処理する worker を、queueConnection の実装で起動し、consumer を返す
 */
export const startProcessMemoWorker = (
  repo: { memoRepository: MemoRepository },
  deps: { queueConnection: QueueConnection },
  options: { concurrency: number },
): JobConsumer =>
  createJobConsumer({
    ...deps.queueConnection,
    concurrency: options.concurrency,
    processor: processMemo(repo),
    queueName: PROCESS_MEMO_QUEUE_NAME,
  })
