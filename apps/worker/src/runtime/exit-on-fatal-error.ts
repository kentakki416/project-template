import { logger } from "@repo/logger"
import { shutdownTelemetry } from "@repo/otel"
import type { JobConsumer } from "@repo/queue"

/**
 * どこでも catch されなかった throw・reject（uncaughtException・unhandledRejection）を受けたら、error のログを出し、
 * 全 queue の consumer に新しいジョブを取らせなくして、溜めたトレース・ログ・メトリクスを送り切ってから exit 1 で終えるように登録する。
 * 何度受けても、動くのは 1 回目だけ
 */
export const setupExitOnFatalError = (deps: { consumers: JobConsumer[] }): void => {
  let isExiting = false
  /**
   * value を Error にして message と一緒に error のログに出し、consumer を閉じ始めて、送り切ってから exit 1 で終える
   */
  const exitOnFatalError = (message: string, value: unknown): void => {
    if (isExiting) return
    isExiting = true
    logger.error(message, value instanceof Error ? value : new Error(String(value)))
    process.exitCode = 1
    // 壊れているかもしれない状態でジョブを続けないよう、処理中のジョブは待たない。exit の後に lock が切れると、BullMQ が待ちに戻して処理し直す
    void Promise.allSettled(deps.consumers.map(async (consumer) => consumer.close()))
    void shutdownTelemetry().then(() => process.exit())
  }
  process.on("uncaughtException", (error) => exitOnFatalError("Uncaught exception", error))
  process.on("unhandledRejection", (reason) => exitOnFatalError("Unhandled rejection", reason))
}
