/**
 * web・mobile から受け取って記録してよいイベント。
 * ここに入れるとユーザーが自分でリクエストを送るだけで記録を偽造できるので、server が記録してよいかを確かめてから記録するイベントは入れない
 */
export const CLIENT_REPORTABLE_EVENT_NAMES = ["memo_viewed"] as const

export const EVENT_NAMES = [
  ...CLIENT_REPORTABLE_EVENT_NAMES,
  "memo_created",
  "memo_deleted",
  "memo_updated",
  "user_logged_in",
] as const
