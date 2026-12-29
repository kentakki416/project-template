import { metrics } from "@opentelemetry/api"
import { MeterProvider, MetricReader } from "@opentelemetry/sdk-metrics"

import { FakeEventTracker } from "../src/fake-tracker"
import { MeteredEventTracker } from "../src/metered-tracker"

import { createDeferred, waitForPendingCallbacks } from "./helper"

/**
 * テストから好きなときにメトリクスを読むための MetricReader。送り先を持たない
 */
class TestMetricReader extends MetricReader {
  /**
   * 送り先が無いので何もしない
   */
  protected async onForceFlush(): Promise<void> {
    return Promise.resolve()
  }

  /**
   * 送り先が無いので何もしない
   */
  protected async onShutdown(): Promise<void> {
    return Promise.resolve()
  }
}

let metricReader: TestMetricReader
let meterProvider: MeterProvider

/**
 * 今までに数えた `app.events.tracked` の値を、イベント名と送り元の組ごとに、イベント名・送り元の順に並べて返す
 */
const collectTrackedEventCounts = async () => {
  const { resourceMetrics } = await metricReader.collect()
  const metric = resourceMetrics.scopeMetrics
    .flatMap((scopeMetrics) => scopeMetrics.metrics)
    .find((scopeMetric) => scopeMetric.descriptor.name === "app.events.tracked")
  return (metric?.dataPoints ?? [])
    .map((dataPoint) => ({
      name: dataPoint.attributes["event.name"],
      source: dataPoint.attributes["event.source"],
      value: Number(dataPoint.value),
    }))
    .sort((a, b) => `${a.name}:${a.source}`.localeCompare(`${b.name}:${b.source}`))
}

describe("MeteredEventTracker", () => {
  describe("正常系", () => {
    /**
     * 前のテストで数えた値が残らないよう、テストごとに meter provider を作り直す
     */
    beforeEach(() => {
      metricReader = new TestMetricReader()
      meterProvider = new MeterProvider({ readers: [metricReader] })
      metrics.setGlobalMeterProvider(meterProvider)
    })

    afterEach(async () => {
      await meterProvider.shutdown()
      metrics.disable()
    })

    it("track したイベントを中の tracker に渡し、イベント名ごとに送り元を付けて数える", async () => {
      const innerTracker = new FakeEventTracker()
      const tracker = new MeteredEventTracker(innerTracker)

      tracker.track({ name: "memo_created", source: "api", userId: 1 })
      tracker.track({ name: "memo_created", source: "api", userId: 2 })
      tracker.track({ name: "memo_deleted", source: "api", userId: 1 })

      expect(innerTracker.inputs.map((input) => input.name)).toEqual(["memo_created", "memo_created", "memo_deleted"])
      expect(await collectTrackedEventCounts()).toEqual([
        { name: "memo_created", source: "api", value: 2 },
        { name: "memo_deleted", source: "api", value: 1 },
      ])
    })

    it("trackAll したイベントを中の tracker にまとめて渡し、1 件ずつ数える", async () => {
      const innerTracker = new FakeEventTracker()
      const tracker = new MeteredEventTracker(innerTracker)

      tracker.trackAll([
        { name: "memo_viewed", source: "web", userId: 1 },
        { name: "memo_viewed", source: "web", userId: 1 },
        { name: "memo_viewed", source: "mobile", userId: 2 },
      ])

      expect(innerTracker.inputs).toHaveLength(3)
      expect(await collectTrackedEventCounts()).toEqual([
        { name: "memo_viewed", source: "mobile", value: 1 },
        { name: "memo_viewed", source: "web", value: 2 },
      ])
    })

    it("trackAll に空の配列を渡すと数えない", async () => {
      const innerTracker = new FakeEventTracker()
      const tracker = new MeteredEventTracker(innerTracker)

      tracker.trackAll([])

      expect(innerTracker.inputs).toHaveLength(0)
      expect(await collectTrackedEventCounts()).toEqual([])
    })

    it("flush は中の tracker の flush が終わるまで resolve しない", async () => {
      const innerTracker = new FakeEventTracker()
      const innerFlush = createDeferred()
      vi.spyOn(innerTracker, "flush").mockReturnValue(innerFlush.promise)
      const tracker = new MeteredEventTracker(innerTracker)

      let isFlushed = false
      const flushing = tracker.flush().then(() => {
        isFlushed = true
      })
      await waitForPendingCallbacks()
      expect(isFlushed).toBe(false)

      innerFlush.resolve()
      await flushing
      expect(isFlushed).toBe(true)
    })
  })

  describe("異常系", () => {
    it("OTel の SDK が起動していない（meter provider が登録されていない）ときも、イベントを中の tracker に渡す", () => {
      const innerTracker = new FakeEventTracker()
      const tracker = new MeteredEventTracker(innerTracker)

      tracker.track({ name: "memo_created", source: "api", userId: 1 })
      tracker.trackAll([
        { name: "memo_updated", source: "api", userId: 1 },
        { name: "memo_deleted", source: "api", userId: 1 },
      ])

      expect(innerTracker.inputs.map((input) => input.name)).toEqual(["memo_created", "memo_updated", "memo_deleted"])
    })
  })
})
