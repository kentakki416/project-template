import { createDataWarehouse } from "@repo/data-warehouse"
import { createDrizzleClient } from "@repo/db"
import { logger } from "@repo/logger"
import { isTelemetryStarted } from "@repo/otel"
import { createJobCountsRecorder, type QueueConnection } from "@repo/queue"
import { createRedisClient } from "@repo/redis"

import { JOB_COUNTS_RECORD_INTERVAL_MS, QUEUE_NAMES } from "./const"
import { env } from "./env"
import { DataWarehouseEventRepository } from "./repository/data-warehouse"
import { DrizzleMemoRepository } from "./repository/drizzle"
import { setupExitOnFatalError } from "./runtime/exit-on-fatal-error"
import { setupGracefulShutdown } from "./runtime/graceful-shutdown"
import { startProcessMemoWorker } from "./workers/process-memo-worker"
import { startTrackEventWorker } from "./workers/track-event-worker"

/**
 * DB・Redis・データウェアハウスにつなぎ、queue ごとの worker を起動して、
 * OTel の SDK を起動していれば queue ごとのジョブの数の記録も始め、終了のシグナルで閉じるように、また致命的なエラーで exit 1 で終えるように登録する
 */
const startWorkers = (): void => {
  const db = createDrizzleClient({
    onError: (error) => {
      logger.error("db idle client error", error)
    },
    replicaUrl: env.DATABASE_REPLICA_URL,
    url: env.DATABASE_URL,
  })
  const redis = createRedisClient({
    onError: (error) => {
      logger.error("redis connection error", error)
    },
    options: { maxRetriesPerRequest: null },
    url: env.REDIS_URL,
  })
  const queueConnection: QueueConnection = { redis, type: "bullmq" }

  const dataWarehouse = env.DATA_WAREHOUSE_TYPE === "none"
    ? createDataWarehouse({ type: "none" })
    : createDataWarehouse({
      database: env.DATA_WAREHOUSE_DATABASE,
      password: env.DATA_WAREHOUSE_PASSWORD,
      type: "clickhouse",
      url: env.DATA_WAREHOUSE_URL ?? "",
      username: env.DATA_WAREHOUSE_USER,
    })

  const memoRepository = new DrizzleMemoRepository(db)
  const eventRepository = new DataWarehouseEventRepository(dataWarehouse)

  const consumers = [
    startProcessMemoWorker({ memoRepository }, { queueConnection }, { concurrency: env.WORKER_CONCURRENCY }),
    startTrackEventWorker({ eventRepository }, { queueConnection }, { concurrency: env.WORKER_CONCURRENCY }),
  ]

  // SDK を起動していないと、記録しても捨てられ、Redis に問い合わせるだけになる
  const jobCountsRecorder = isTelemetryStarted()
    ? createJobCountsRecorder({
      ...queueConnection,
      intervalMs: JOB_COUNTS_RECORD_INTERVAL_MS,
      queueNames: QUEUE_NAMES,
    })
    : undefined

  setupGracefulShutdown({ consumers, dataWarehouse, db, jobCountsRecorder, redis })
  setupExitOnFatalError({ consumers })

  logger.info("worker started", {
    concurrency: env.WORKER_CONCURRENCY,
    dataWarehouseType: env.DATA_WAREHOUSE_TYPE,
    queues: QUEUE_NAMES,
  })
}

startWorkers()
