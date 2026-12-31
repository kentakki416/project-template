import cors from "cors"
import express from "express"
import helmet from "helmet"

import { createDrizzleClient } from "@repo/db"
import { convertThrownValueToError } from "@repo/errors"
import { createEventTracker } from "@repo/events"
import { logger } from "@repo/logger"
import { shutdownTelemetry } from "@repo/otel"
import { createJobQueue, type QueueConnection, TRACK_EVENT_QUEUE_NAME } from "@repo/queue"
import { createRedisClient } from "@repo/redis"

import { GoogleOAuthClient } from "./client/google-oauth"
import { AdminAuthDevLoginController } from "./controller/admin/auth/dev-login"
import { AdminAuthGoogleController } from "./controller/admin/auth/google"
import { AdminAuthLogoutController } from "./controller/admin/auth/logout"
import { AdminAuthRefreshController } from "./controller/admin/auth/refresh"
import { AdminMeGetController } from "./controller/admin/me/get"
import { AdminUserDetailController } from "./controller/admin/user/detail"
import { AdminUserListController } from "./controller/admin/user/list"
import { AuthDevLoginController } from "./controller/auth/dev-login"
import { AuthGoogleController } from "./controller/auth/google"
import { AuthLogoutController } from "./controller/auth/logout"
import { AuthRefreshController } from "./controller/auth/refresh"
import { EventCreateController } from "./controller/event/create"
import { HealthLivenessController } from "./controller/health/liveness"
import { HealthReadinessController } from "./controller/health/readiness"
import { MemoCreateController } from "./controller/memo/create"
import { MemoDeleteController } from "./controller/memo/delete"
import { MemoDetailController } from "./controller/memo/detail"
import { MemoListController } from "./controller/memo/list"
import { MemoUpdateController } from "./controller/memo/update"
import { UserGetController } from "./controller/user/get"
import { env } from "./env"
import { authMiddleware } from "./middleware/auth"
import { flushEventsBeforeResponse } from "./middleware/flush-events"
import { apiRateLimiter } from "./middleware/rate-limit"
import { requestLogger } from "./middleware/request-logger"
import { unhandledExceptionHandler } from "./middleware/unhandled-exception-handler"
import {
  DrizzleAdminRepository,
  DrizzleAuthAccountRepository,
  DrizzleDatabaseHealthRepository,
  DrizzleMemoRepository,
  DrizzleTransactionRunner,
  DrizzleUserRepository,
} from "./repository/drizzle"
import { IoRedisHealthRepository, IoRedisRefreshTokenRepository } from "./repository/redis"
import { adminRouter, mountAdminApi } from "./routes/admin-router"
import { authRouter } from "./routes/auth-router"
import { eventRouter } from "./routes/event-router"
import { healthRouter } from "./routes/health-router"
import { memoRouter } from "./routes/memo-router"
import { userRouter } from "./routes/user-router"

const db = createDrizzleClient({
  onError: (error) => {
    logger.error("db idle client error", error)
  },
  replicaUrl: env.DATABASE_REPLICA_URL,
  url: env.DATABASE_URL,
})
const redis = createRedisClient({
  onError: (error) => {
    // Redis には refresh token と queue を載せているので、接続の障害は error で残す
    logger.error("redis connection error", error)
  },
  url: env.REDIS_URL,
})
const queueConnection: QueueConnection = { redis, type: "bullmq" }

const userRepository = new DrizzleUserRepository(db)
const authAccountRepository = new DrizzleAuthAccountRepository(db)
const transactionRunner = new DrizzleTransactionRunner(db)
const memoRepository = new DrizzleMemoRepository(db)
const databaseHealthRepository = new DrizzleDatabaseHealthRepository(db)
const redisHealthRepository = new IoRedisHealthRepository(redis)
const refreshTokenRepository = new IoRedisRefreshTokenRepository(redis)
const adminRepository = new DrizzleAdminRepository(db)
/**
 * 一般ユーザーと同じ Redis に置くので、keyPrefix を分けて jti が混ざらないようにする
 */
const adminRefreshTokenRepository = new IoRedisRefreshTokenRepository(redis, "admin_refresh_token")

const googleOAuthClient = new GoogleOAuthClient(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET)

const eventTracker = env.EVENT_TRACKER_TYPE === "none"
  ? createEventTracker({ type: "none" })
  : createEventTracker({
    queue: createJobQueue({ ...queueConnection, queueName: TRACK_EVENT_QUEUE_NAME }),
    type: "queue",
  })

const healthLivenessController = new HealthLivenessController()
const healthReadinessController = new HealthReadinessController({ databaseHealthRepository, redisHealthRepository })

const authGoogleController = new AuthGoogleController(
  { authAccountRepository, refreshTokenRepository, transactionRunner, userRepository },
  { eventTracker, googleOAuthClient },
)
const authRefreshController = new AuthRefreshController({ refreshTokenRepository })
const authLogoutController = new AuthLogoutController({ refreshTokenRepository })

const userGetController = new UserGetController({ userRepository })

const authDevLoginController = process.env.NODE_ENV !== "production"
  ? new AuthDevLoginController({ refreshTokenRepository, userRepository })
  : undefined

const adminAuthGoogleController = new AdminAuthGoogleController(
  { adminRepository, refreshTokenRepository: adminRefreshTokenRepository },
  { googleOAuthClient },
)
const adminAuthRefreshController = new AdminAuthRefreshController({
  adminRepository,
  refreshTokenRepository: adminRefreshTokenRepository,
})
const adminAuthLogoutController = new AdminAuthLogoutController({ refreshTokenRepository: adminRefreshTokenRepository })
const adminMeGetController = new AdminMeGetController({ adminRepository })
const adminUserListController = new AdminUserListController({ userRepository })
const adminUserDetailController = new AdminUserDetailController({ authAccountRepository, userRepository })

const adminAuthDevLoginController = process.env.NODE_ENV !== "production"
  ? new AdminAuthDevLoginController({ adminRepository, refreshTokenRepository: adminRefreshTokenRepository })
  : undefined

const memoListController = new MemoListController({ memoRepository })
const memoDetailController = new MemoDetailController({ memoRepository })

const eventCreateController = new EventCreateController({ eventTracker })

const memoCreateController = new MemoCreateController({ memoRepository }, { eventTracker })
const memoUpdateController = new MemoUpdateController({ memoRepository }, { eventTracker })
const memoDeleteController = new MemoDeleteController({ memoRepository }, { eventTracker })

const app = express()

// 間にあるプロキシ 1 段（ALB など）が付けた X-Forwarded-For から、クライアントの IP を取る。
// 取らないと全員がプロキシの IP になり、IP ごとのレート制限が効かない
app.set("trust proxy", 1)

// helmet は Cross-Origin-Resource-Policy を same-origin にするので、別のオリジンの画面から <img> などで読ませるときは
// crossOriginResourcePolicy を cross-origin にする
app.use(helmet())

app.use(
  cors({
    credentials: true,
    origin: env.FRONTEND_URL,
  })
)

app.use(express.json())

app.use(authMiddleware)

app.use(requestLogger)

if (env.FLUSH_EVENTS_BEFORE_RESPONSE) {
  app.use(flushEventsBeforeResponse(eventTracker))
}

app.use(
  "/api/health",
  healthRouter({
    liveness: healthLivenessController,
    readiness: healthReadinessController,
  })
)
// /api/health はロードバランサーが死活監視で頻繁に呼ぶので、レート制限より前に登録して外す。制限に掛かると target が unhealthy になる
app.use(apiRateLimiter)
app.use(
  "/api/auth",
  authRouter({
    devLogin: authDevLoginController,
    google: authGoogleController,
    logout: authLogoutController,
    refresh: authRefreshController,
  })
)
app.use(
  "/api/user",
  userRouter({
    get: userGetController,
  })
)
app.use(
  "/api/events",
  eventRouter({
    create: eventCreateController,
  })
)
mountAdminApi(
  app,
  adminRouter({
    authDevLogin: adminAuthDevLoginController,
    authGoogle: adminAuthGoogleController,
    authLogout: adminAuthLogoutController,
    authRefresh: adminAuthRefreshController,
    meGet: adminMeGetController,
    userDetail: adminUserDetailController,
    userList: adminUserListController,
  })
)
app.use(
  "/api/memo",
  memoRouter({
    create: memoCreateController,
    delete: memoDeleteController,
    detail: memoDetailController,
    list: memoListController,
    update: memoUpdateController,
  })
)

// Express は handler の throw と、handler が返した Promise の reject を、後ろに登録された引数が 4 つの middleware に渡すので、
// すべてのルートの後に登録する
app.use(unhandledExceptionHandler)

const server = app.listen(env.PORT, (error) => {
  if (error) {
    logger.error("API server failed to start", error, { port: env.PORT })
    void shutdownTelemetry().then(() => process.exit(1))
    return
  }
  logger.info("API server running", {
    environment: env.NODE_ENV,
    port: env.PORT,
    url: `http://localhost:${env.PORT}`,
  })
})

let isShuttingDown = false
let isExitingOnFatalError = false

/**
 * 新しい接続を受け付けなくし、処理中のリクエストが終わってから DB と Redis の接続を閉じ、溜めたトレース・ログ・メトリクスを送り切ってプロセスを終える。
 * 待つ間に致命的なエラーが来ていれば exit 1、来ていなければ exit 0 で終え、何度呼んでも 1 回しか動かない
 */
const shutdown = async (signal: string): Promise<void> => {
  if (isShuttingDown) return
  isShuttingDown = true
  logger.info("Shutdown initiated", { signal })
  server.close(async () => {
    await Promise.all([
      db.$disconnect(),
      redis.quit(),
    ])
    logger.info("Shutdown completed")
    await shutdownTelemetry()
    process.exit(isExitingOnFatalError ? 1 : 0)
  })
}
process.on("SIGTERM", () => void shutdown("SIGTERM"))
process.on("SIGINT", () => void shutdown("SIGINT"))

/**
 * catch されなかった値を Error にして message と一緒に error のログに出し、HTTP の接続をすべて切って、溜めたトレース・ログ・メトリクスを送り切ってから exit 1 で終える。
 * 何度呼ばれても、動くのは 1 回目だけ
 */
const exitOnFatalError = (message: string, uncaughtValue: unknown): void => {
  // ログの書き込みが例外を起こす壊れ方だと、ログを出すたびに次の例外が来て、送り切るのを待つ間ずっと止まらないので、2 回目からはログも出さない
  if (isExitingOnFatalError) return
  isExitingOnFatalError = true
  // ログを出すところで投げても、2 回目として捨てられて終えられなくならないよう、終える処理は finally に置く
  try {
    logger.error(message, convertThrownValueToError(uncaughtValue))
  } finally {
    // 送り切るのを待つ間に、壊れているかもしれない状態でリクエストを処理しないように、接続も切る。
    // close だけでは、keep-alive の接続で来る次のリクエストを受けてしまう
    server.close()
    server.closeAllConnections()
    void shutdownTelemetry().then(() => process.exit(1))
  }
}

// setTimeout やイベントのコールバックの中など、unhandledExceptionHandler に届かない場所で投げられ、どこでも catch されなかった例外が来る
process.on("uncaughtException", (error) => exitOnFatalError("Uncaught exception", error))

// await していない Promise など、unhandledExceptionHandler に届かない場所で reject され、どこでも catch されなかったものが来る
process.on("unhandledRejection", (reason) => exitOnFatalError("Unhandled rejection", reason))
