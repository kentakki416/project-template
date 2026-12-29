import { type JobConsumer, PROCESS_MEMO_QUEUE_NAME, startBullMQWorker } from "@repo/queue"
import type { Redis } from "@repo/redis"

import { processMemo, type ProcessMemoRepo } from "../jobs/process-memo"

/**
 * process-memo の queue のジョブを、concurrency 件まで同時に処理する BullMQ の worker を起動し、consumer を返す
 */
export const startProcessMemoWorker = (
  repo: ProcessMemoRepo,
  deps: { redis: Redis },
  options: { concurrency: number },
): JobConsumer =>
  startBullMQWorker(deps.redis, {
    concurrency: options.concurrency,
    processor: processMemo(repo),
    queueName: PROCESS_MEMO_QUEUE_NAME,
  })
