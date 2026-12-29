import { type JobConsumer, PROCESS_MEMO_QUEUE_NAME, startBullMQWorker } from "@repo/queue"
import type { Redis } from "@repo/redis"

import { processMemo } from "../jobs/process-memo"
import type { MemoRepository } from "../repository"

/**
 * process-memo の queue のジョブを、concurrency 件まで同時に処理する BullMQ の worker を起動し、consumer を返す
 */
export const startProcessMemoWorker = (
  repo: { memoRepository: MemoRepository },
  deps: { redis: Redis },
  options: { concurrency: number },
): JobConsumer =>
  startBullMQWorker(deps.redis, {
    concurrency: options.concurrency,
    processor: processMemo(repo),
    queueName: PROCESS_MEMO_QUEUE_NAME,
  })
