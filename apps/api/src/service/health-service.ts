import { ok, Result } from "@repo/errors"
import { logger } from "@repo/logger"

import { DatabaseHealthRepository, RedisHealthRepository } from "../repository"

export type ServiceStatus = {
  latency_ms: number
  status: "ok" | "error"
}

export type ReadinessResult = {
  database: ServiceStatus
  redis: ServiceStatus
}

export type CheckReadinessRepo = {
  databaseHealthRepository: DatabaseHealthRepository
  redisHealthRepository: RedisHealthRepository
}

/**
 * DB と Redis に ping して、それぞれの成否と応答までの時間（ms）を返す。ping の失敗は status: "error" として結果に含め、業務エラーにはしない
 */
export const checkReadiness = async (
  repo: CheckReadinessRepo,
): Promise<Result<ReadinessResult>> => {
  const [database, redis] = await Promise.all([
    checkService("Database", repo.databaseHealthRepository),
    checkService("Redis", repo.redisHealthRepository),
  ])

  return ok({
    database,
    redis,
  })
}

/**
 * repo に ping して、成否と応答までの時間（ms）を返す。失敗しても throw せず、error のログを残して status: "error" を返す
 */
const checkService = async (
  name: string,
  repo: { ping(): Promise<void> },
): Promise<ServiceStatus> => {
  const start = Date.now()
  try {
    await repo.ping()
    return {
      latency_ms: Date.now() - start,
      status: "ok",
    }
  } catch (error) {
    logger.error(
      `HealthService: ${name} check failed`,
      error instanceof Error ? error : new Error("Unknown error")
    )
    return {
      latency_ms: Date.now() - start,
      status: "error",
    }
  }
}
