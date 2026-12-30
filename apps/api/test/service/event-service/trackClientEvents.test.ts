import { logger } from "@repo/logger"

import { trackClientEvents } from "../../../src/service/event-service"
import { FakeEventTracker } from "../../fake-event-tracker"

const RECEIVED_AT = new Date("2026-12-30T05:00:00.000Z")

/**
 * reportedOccurredAt に申告されたイベントの時刻を持つ、memo_viewed のイベントを作る
 */
const buildClientEvent = (reportedOccurredAt: Date) => ({
  name: "memo_viewed" as const,
  properties: { memo_id: 1 },
  reportedOccurredAt,
})

describe("trackClientEvents", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(RECEIVED_AT)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe("正常系", () => {
    it("申告された時刻が範囲の中なら、その時刻で web のイベントとして渡し、受け付けた件数を返す", async () => {
      const eventTracker = new FakeEventTracker()
      const warnSpy = vi.spyOn(logger, "warn")
      const reportedOccurredAt = new Date(RECEIVED_AT.getTime() - 30 * 1000)

      const result = await trackClientEvents({ events: [buildClientEvent(reportedOccurredAt)], userId: 42 }, { eventTracker })

      expect(result).toEqual({ ok: true, value: 1 })
      expect(eventTracker.inputs).toEqual([
        { name: "memo_viewed", occurredAt: reportedOccurredAt, properties: { memo_id: 1 }, source: "web", userId: 42 },
      ])
      expect(warnSpy).not.toHaveBeenCalled()
    })
  })

  describe("異常系", () => {
    it("申告された時刻が範囲の外なら受け取った時刻を渡し、替えた件数を warn のログに出す。範囲の中のイベントはそのまま渡す", async () => {
      const eventTracker = new FakeEventTracker()
      const warnSpy = vi.spyOn(logger, "warn")
      const inRangeOccurredAt = new Date(RECEIVED_AT.getTime() - 30 * 1000)

      const result = await trackClientEvents(
        {
          events: [
            buildClientEvent(new Date(RECEIVED_AT.getTime() - 2 * 60 * 60 * 1000)),
            buildClientEvent(new Date("1800-01-01T00:00:00.000Z")),
            buildClientEvent(inRangeOccurredAt),
          ],
          userId: 42,
        },
        { eventTracker },
      )

      expect(result).toEqual({ ok: true, value: 3 })
      expect(eventTracker.inputs.map((input) => input.occurredAt)).toEqual([RECEIVED_AT, RECEIVED_AT, inRangeOccurredAt])
      expect(warnSpy).toHaveBeenCalledTimes(1)
      expect(warnSpy).toHaveBeenCalledWith(expect.any(String), { count: 2 })
    })
  })
})
