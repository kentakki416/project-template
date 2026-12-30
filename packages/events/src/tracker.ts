import type { TrackEventInput } from "./event"

/**
 * ユーザーの行動イベントを送る。分析のための送出の失敗でリクエストを失敗させないよう、track・trackAll は成否を返さず、失敗は実装が catch してログに出す
 */
export interface EventTracker {
  /**
   * 送出中のイベントがすべて終わるまで待つ。送出に失敗しても reject しない
   */
  flush(): Promise<void>
  /**
   * イベントを 1 件送出する。送出の成否は返さない
   */
  track(input: TrackEventInput): void
  /**
   * 複数のイベントをまとめて送出する。送出の成否は返さない
   */
  trackAll(inputs: TrackEventInput[]): void
}
