import { createJobConsumer, type JobConsumer, type QueueConnection, TRACK_EVENT_QUEUE_NAME } from "@repo/queue"

import { trackEvent } from "../jobs/track-event"
import type { EventRepository } from "../repository"

export type StartTrackEventWorkerArgs = {
  concurrency: number
  eventRepository: EventRepository
  queueConnection: QueueConnection
}

/**
 * track-event の queue のジョブを、concurrency 件まで同時に処理する worker を、queueConnection の実装で起動し、consumer を返す
 */
export const startTrackEventWorker = (
  args: StartTrackEventWorkerArgs,
): JobConsumer =>
  createJobConsumer({
    ...args.queueConnection,
    concurrency: args.concurrency,
    processor: trackEvent({ eventRepository: args.eventRepository }),
    queueName: TRACK_EVENT_QUEUE_NAME,
  })
