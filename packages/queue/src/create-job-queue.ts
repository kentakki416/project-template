import type { Redis } from "@repo/redis"

import { BullMQJobQueue } from "./bullmq/queue"
import type { JobQueue } from "./types"

export type JobQueueConfig = {
  queueName: string
  redis: Redis
  type: "bullmq"
}

/**
 * 設定の type に合わせて、queueName の queue にジョブを積む JobQueue を作る（bullmq なら BullMQ の Queue）
 */
export const createJobQueue = <T>(config: JobQueueConfig): JobQueue<T> => {
  switch (config.type) {
  case "bullmq":
    return new BullMQJobQueue<T>(config.redis, config.queueName)
  }
}
