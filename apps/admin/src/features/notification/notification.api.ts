import "server-only"

import { AdminNotification } from "./notification.entity"

/**
 * テンプレートでは通知の元を持たないため、常に空を返す。
 * プロジェクトで通知を作るときは、ここを API の呼び出しに差し替える（画面側は変えなくてよい）
 */
export const notificationApi = {
  /**
   * admin への通知の一覧を返す。今は常に空の配列
   */
  getList: async (): Promise<AdminNotification[]> => [],

  /**
   * admin への通知をすべて既読にする。今は何もしない
   */
  markAllAsRead: async (): Promise<void> => {
    /**
     * テンプレートでは既読にする通知が無い
     */
  },
}
