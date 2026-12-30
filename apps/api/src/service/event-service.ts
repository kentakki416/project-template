import { isReportedOccurredAtWithinRange, resolveEventOccurredAt } from "@repo/domain"
import { ok, Result } from "@repo/errors"
import type { EventTracker, TrackEventInput } from "@repo/events"
import { logger } from "@repo/logger"

/**
 * web が送った行動イベントを、userId のユーザーのものとして記録に回し、受け付けた件数を返す。
 * イベントの時刻は web が申告した時刻（reportedOccurredAt）にし、受け取った時刻（receivedAt）から離れすぎていれば受け取った時刻にして、替えた件数を warn のログに出す
 */
export const trackClientEvents = async (
  input: {
    events: (Pick<TrackEventInput, "name" | "properties"> & { reportedOccurredAt: Date })[]
    receivedAt: Date
    userId: number
  },
  deps: { eventTracker: EventTracker },
): Promise<Result<number>> => {
  const outOfRangeOccurredAtCount = input.events.filter(
    (event) => !isReportedOccurredAtWithinRange(event.reportedOccurredAt, input.receivedAt),
  ).length
  // 受け取った時刻に替えたイベントは events テーブルで見分けられないので、時計が狂った端末があることをログで分かるようにする
  if (outOfRangeOccurredAtCount > 0) {
    logger.warn("Replaced out-of-range occurredAt with the received time", { count: outOfRangeOccurredAtCount })
  }

  deps.eventTracker.trackAll(
    input.events.map((event) => ({
      name: event.name,
      occurredAt: resolveEventOccurredAt(event.reportedOccurredAt, input.receivedAt),
      properties: event.properties,
      source: "web" as const,
      userId: input.userId,
    })),
  )
  return ok(input.events.length)
}
