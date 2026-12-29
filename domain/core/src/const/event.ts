/**
 * web・mobile が `POST /api/events` で送ってよいイベント。server が記録してよいかを確かめてから記録するイベントは入れない。
 * クライアントから受け取ると、送るだけで記録を偽造できるため
 */
export const CLIENT_REPORTABLE_EVENT_NAMES = ["memo_viewed"] as const

export const EVENT_NAMES = [
  ...CLIENT_REPORTABLE_EVENT_NAMES,
  "memo_created",
  "memo_deleted",
  "memo_updated",
  "user_logged_in",
] as const
