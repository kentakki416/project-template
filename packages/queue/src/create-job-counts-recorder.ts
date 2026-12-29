import type { Redis } from "@repo/redis"

import { startJobCountsRecorder } from "./bullmq/job-counts-recorder"
import type { JobCountsRecorder } from "./types"

export type JobCountsRecorderConfig = {
  intervalMs: number
  queueNames: readonly string[]
  redis: Redis
  type: "bullmq"
}

/**
 * 設定の type に合わせて、queueNames の各 queue の状態ごとのジョブの数を intervalMs ごとにメトリクスに記録する recorder を作り、
 * 止めるための JobCountsRecorder を返す。作った時点で記録を始める
 */
export const createJobCountsRecorder = (config: JobCountsRecorderConfig): JobCountsRecorder => {
  switch (config.type) {
  case "bullmq":
    return startJobCountsRecorder(config.redis, {
      intervalMs: config.intervalMs,
      queueNames: config.queueNames,
    })
  }
}
