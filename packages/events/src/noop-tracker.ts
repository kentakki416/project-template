import type { EventTracker } from "./tracker"

/**
 * worker を動かさない環境で使う。queue に入れても処理する worker がいないと、ジョブが Redis に溜まり続ける。
 */
export class NoopEventTracker implements EventTracker {
  /**
   * 待つ送出が無いので、すぐに終わる
   */
  public async flush(): Promise<void> {
    /**
     * 送出しないので、待つものは無い
     */
  }

  public track(): void {
    /**
     * 捨てる
     */
  }

  public trackAll(): void {
    /**
     * 捨てる
     */
  }
}
