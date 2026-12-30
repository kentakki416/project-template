import type { EventTracker } from "./tracker"

/**
 * イベントを送らずに捨てる EventTracker。worker を動かさない環境で、処理されないジョブを queue に溜めないために使う
 */
export class NoopEventTracker implements EventTracker {
  public async flush(): Promise<void> {
    // 送出しないので、待たずにすぐ終わる
  }

  public track(): void {
    // 捨てる
  }

  public trackAll(): void {
    // 捨てる
  }
}
