import cors from "cors"
import express from "express"
import helmet from "helmet"

import { createDrizzleClient } from "@repo/db"
import { type EventTracker, NoopEventTracker, QueueEventTracker } from "@repo/events"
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
/**
 * Redis は refresh token と queue の両方を載せているため、障害は error として残す。
 */
const redis = createRedisClient({
  onError: (error) => {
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
const adminRefreshTokenRepository = new IoRedisRefreshTokenRepository(redis, "admin_refresh_token")

const googleOAuthClient = new GoogleOAuthClient(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET)

const eventTracker: EventTracker = env.EVENT_TRACKER_TYPE === "queue"
  ? new QueueEventTracker(createJobQueue({ ...queueConnection, queueName: TRACK_EVENT_QUEUE_NAME }))
  : new NoopEventTracker()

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

const eventCreateController = new EventCreateController(eventTracker)

const memoCreateController = new MemoCreateController({ memoRepository }, { eventTracker })
const memoUpdateController = new MemoUpdateController({ memoRepository }, { eventTracker })
const memoDeleteController = new MemoDeleteController({ memoRepository }, { eventTracker })

const app = express()

/**
 * ALB 越しの X-Forwarded-For から実 IP を取る。設定しないと全ユーザーが
 * プロキシの内部 IP として扱われ、IP 単位のレート制限が機能しない。
 * 値はプロキシの段数（プロキシが無い環境では false）。
 */
app.set("trust proxy", 1)

/**
 * 別オリジンのフロントから <img> 等で読む場合は crossOriginResourcePolicy を
 * cross-origin に緩める。
 */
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
/**
 * ヘルスチェック（/api/health）はロードバランサの死活監視で高頻度に叩かれるため、本ミドル
 * ウェアより前に登録して対象外にしている（制限に巻き込むと target が unhealthy 判定される恐れ）。
 */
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

/**
 * Express は handler の throw と、handler が返した Promise の reject を next(err) に渡し、後ろに登録された引数が 4 つの middleware を呼ぶ。そのため、すべてのルートの後に登録する
 */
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
 * API サーバーを止める。新しい接続を受け付けなくし、処理中のリクエストが終わってから DB と Redis の接続を閉じ、
 * 溜めたトレース・ログ・メトリクスを送り切って、exit 0 でプロセスを終える。待つ間に致命的なエラーが来ていたら exit 1 にする。受けた signal はログに残す。
 * シグナルを何度受けても 1 回しか動かない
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
 * どこでも catch されなかった例外・reject を error のログに出し、接続をすべて切って、溜めたトレース・ログ・メトリクスを送り切ってから exit 1 で終える。
 * 何度呼ばれても、ログを出して終えるのは 1 回目だけ
 */
const exitOnFatalError = (message: string, error: Error): void => {
  /**
   * 送り切るのを待つ間に来た例外は捨てる。ログの書き込みが例外を起こす壊れ方だと、ログを出すたびに次の例外が来て、待つ間ずっと止まらないため
   */
  if (isExitingOnFatalError) return
  isExitingOnFatalError = true
  logger.error(message, error)
  /**
   * 送り切るのを待つ間に、壊れているかもしれない状態でリクエストを処理しないため。close だけでは、keep-alive の接続で来る次のリクエストを受けてしまう
   */
  server.close()
  server.closeAllConnections()
  void shutdownTelemetry().then(() => process.exit(1))
}

/**
 * setTimeout やイベントのコールバックの中など、リクエストの処理の外で投げられ、どこでも catch されなかった例外が来る（unhandledExceptionHandler には届かない）
 */
process.on("uncaughtException", (error) => exitOnFatalError("Uncaught exception", error))

/**
 * await していない Promise など、リクエストの処理の await のつながりの外で reject され、どこでも catch されなかったものが来る（unhandledExceptionHandler には届かない）
 */
process.on("unhandledRejection", (reason) => exitOnFatalError("Unhandled rejection", reason as Error))
