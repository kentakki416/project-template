import { type JobConsumer, startBullMQWorker, TRACK_EVENT_QUEUE_NAME } from "@repo/queue"
import type { Redis } from "@repo/redis"

import { trackEvent, type TrackEventRepo } from "../jobs/track-event"

/**
 * track-event の queue のジョブを、concurrency 件まで同時に処理する BullMQ の worker を起動し、consumer を返す
 */
export const startTrackEventWorker = (
  repo: TrackEventRepo,
  deps: { redis: Redis },
  options: { concurrency: number },
): JobConsumer =>
  startBullMQWorker(deps.redis, {
    concurrency: options.concurrency,
    processor: trackEvent(repo),
    queueName: TRACK_EVENT_QUEUE_NAME,
  })
