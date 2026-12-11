import { Router } from "express"

import { UserGetController } from "../controller/user/get"

type UserRouterControllers = {
  get?: UserGetController
}

/**
 * ログイン中のユーザー自身の API（プロフィールの取得）の router を作る。渡された Controller のルートだけを登録する
 */
export const userRouter = (controllers: UserRouterControllers): Router => {
  const router = Router()

  if (controllers.get) {
    const controller = controllers.get
    router.get("/", async (req, res) => controller.execute(req, res))
  }

  return router
}
