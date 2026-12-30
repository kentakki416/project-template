/**
 * web・mobile が `POST /api/events` で送ってよいイベント。
 * 送るだけで記録を偽造できてしまうので、server が記録してよいかを確かめてから記録するイベントは入れない
 */
export const CLIENT_REPORTABLE_EVENT_NAMES = ["memo_viewed"] as const

export const EVENT_NAMES = [
  ...CLIENT_REPORTABLE_EVENT_NAMES,
  "memo_created",
  "memo_deleted",
  "memo_updated",
  "user_logged_in",
] as const
