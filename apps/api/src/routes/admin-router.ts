import { Express, Router } from "express"

import { ADMIN_PATH_PREFIX } from "../const"
import { AdminAuthDevLoginController } from "../controller/admin/auth/dev-login"
import { AdminAuthGoogleController } from "../controller/admin/auth/google"
import { AdminAuthLogoutController } from "../controller/admin/auth/logout"
import { AdminAuthRefreshController } from "../controller/admin/auth/refresh"
import { AdminMeGetController } from "../controller/admin/me/get"
import { AdminUserDetailController } from "../controller/admin/user/detail"
import { AdminUserListController } from "../controller/admin/user/list"
import { adminAuthMiddleware } from "../middleware/admin-auth"

type AdminRouterControllers = {
  authDevLogin?: AdminAuthDevLoginController
  authGoogle?: AdminAuthGoogleController
  authLogout?: AdminAuthLogoutController
  authRefresh?: AdminAuthRefreshController
  meGet?: AdminMeGetController
  userDetail?: AdminUserDetailController
  userList?: AdminUserListController
}

/**
 * admin の API（ログイン・token の更新・ログアウト・自分の情報・ユーザーの一覧と詳細）の router を作る。渡された Controller のルートだけを登録する
 */
export const adminRouter = (controllers: AdminRouterControllers): Router => {
  const router = Router()

  if (controllers.authGoogle) {
    const controller = controllers.authGoogle
    router.post("/auth/google", async (req, res) => controller.execute(req, res))
  }

  if (controllers.authDevLogin) {
    const controller = controllers.authDevLogin
    router.post("/auth/dev-login", async (req, res) => controller.execute(req, res))
  }

  if (controllers.authRefresh) {
    const controller = controllers.authRefresh
    router.post("/auth/refresh", async (req, res) => controller.execute(req, res))
  }

  if (controllers.authLogout) {
    const controller = controllers.authLogout
    router.post("/auth/logout", async (req, res) => controller.execute(req, res))
  }

  if (controllers.meGet) {
    const controller = controllers.meGet
    router.get("/me", async (req, res) => controller.execute(req, res))
  }

  if (controllers.userList) {
    const controller = controllers.userList
    router.get("/users", async (req, res) => controller.execute(req, res))
  }

  if (controllers.userDetail) {
    const controller = controllers.userDetail
    router.get("/users/:id", async (req, res) => controller.execute(req, res))
  }

  return router
}

/**
 * admin の router を ADMIN_PATH_PREFIX に mount し、router の前で adminAuthMiddleware を通す
 */
export const mountAdminApi = (app: Express, router: Router): void => {
  /**
   * adminAuthMiddleware は全体ではなく mount の中に置く。Express 5 の mount と Router は大文字小文字を区別しないので、
   * 全体に適用して req.path を文字列で比べると、/API/Admin/... が admin の判定をすり抜けて Router に届くため。
   * mount の中なら、Router に届くリクエストは必ず adminAuthMiddleware を通る
   */
  app.use(ADMIN_PATH_PREFIX, adminAuthMiddleware, router)
}
