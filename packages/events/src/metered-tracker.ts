import { type Counter, metrics } from "@opentelemetry/api"

import type { TrackEventInput } from "./event"
import type { EventTracker } from "./tracker"

export class MeteredEventTracker implements EventTracker {
  private readonly _trackedEventCounter: Counter
  private readonly _tracker: EventTracker

  /**
   * 送出を tracker に任せ、送出したイベントを OTel のメトリクス（`app.events.tracked`）でイベント名・送り元ごとに数える tracker を作る。
   * OTel の SDK を起動する前に作ると何も数えないので、起動した後に作る
   */
  constructor(tracker: EventTracker) {
    this._tracker = tracker
    this._trackedEventCounter = metrics.getMeter("@repo/events").createCounter("app.events.tracked", {
      description: "Number of user behavior events tracked",
      unit: "{event}",
    })
  }

  /**
   * 中の tracker の送出中のイベントがすべて終わるまで待つ
   */
  public async flush(): Promise<void> {
    await this._tracker.flush()
  }

  /**
   * イベントを 1 件、中の tracker で送出して数える
   */
  public track(input: TrackEventInput): void {
    this._tracker.track(input)
    this._countTrackedEvent(input)
  }

  /**
   * 複数のイベントをまとめて中の tracker で送出し、1 件ずつ数える
   */
  public trackAll(inputs: TrackEventInput[]): void {
    this._tracker.trackAll(inputs)
    for (const input of inputs) {
      this._countTrackedEvent(input)
    }
  }

  /**
   * 送出したイベントの数を、イベント名と送り元ごとに 1 増やす。中の tracker が送出に失敗したものも数える
   */
  private _countTrackedEvent(input: TrackEventInput): void {
    this._trackedEventCounter.add(1, { "event.name": input.name, "event.source": input.source })
  }
}
