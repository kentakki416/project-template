import "server-only"

import { AdminNotification } from "./notification.entity"

export const notificationApi = {
  /**
   * admin への通知の一覧を返す。今は常に空の配列
   */
  getList: async (): Promise<AdminNotification[]> => [],

  /**
   * admin への通知をすべて既読にする。今は何もしない
   */
  markAllAsRead: async (): Promise<void> => {
    // テンプレートでは既読にする通知が無い
  },
}
