import * as Notifications from "expo-notifications"

/**
 * 毎日の通知の許可を求める・予約する・取り消す関数を返す
 */
export function useNotification() {
  /**
   * 通知の許可を求める。許可されなければアラートで知らせて false、許可されれば true を返す
   */
  const requestPermission = async () => {
    const { status } = await Notifications.requestPermissionsAsync()
    if (status !== "granted") {
      alert("通知が許可されていません")
      return false
    }
    return true
  }

  /**
   * 予約済みの通知をすべて取り消してから、毎日 hour 時 minute 分に「メモを書きましょう」の通知を予約する
   */
  const schedule = async (hour: number, minute: number) => {
    await Notifications.cancelAllScheduledNotificationsAsync()
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "メモを書きましょう",
        body: "今日の気づきやアイディアを記録しよう",
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute,
      }
    })
  }

  /**
   * 予約済みの通知をすべて取り消す
   */
  const cancelAll = async() => {
    await Notifications.cancelAllScheduledNotificationsAsync()
  }

  return { requestPermission, schedule, cancelAll }
}