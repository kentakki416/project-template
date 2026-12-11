import { logger } from "@repo/logger"
import type { JobProcessor, TrackEventJobData } from "@repo/queue"

import type { EventRepository } from "../repository"

export type TrackEventDeps = {
  eventRepository: EventRepository
}

/**
 * track-event のジョブの処理を作る。ジョブの行動イベントをまとめてデータウェアハウスに入れ、イベントが無ければ何もしない。入れるのに失敗したら throw する
 */
export const trackEvent = (
  deps: TrackEventDeps,
): JobProcessor<TrackEventJobData> =>
  async (message) => {
    const { events } = message.data
    if (events.length === 0) return

    /**
     * 1 ジョブのイベントを 1 回の INSERT にまとめる（ClickHouse は小さな INSERT を大量に受けるとマージの負荷で遅くなる）。
     * 失敗を握りつぶすと BullMQ がジョブを成功として扱いリトライしないので、await して throw させる
     */
    await deps.eventRepository.insertAll(events)

    logger.debug("trackEvent: inserted", {
      count: events.length,
      jobId: message.id,
    })
  }
