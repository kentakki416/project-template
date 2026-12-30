# PR 1 — 致命的なエラーのログと終え方を直し、Google の invalid_grant を 401 にする

## 何をするか

api の `unhandledRejection` で Error でない値もログに残し、worker・cron に `uncaughtException`・`unhandledRejection` の処理を足す。Google の認可 code が `invalid_grant` で拒まれたら、`POST /api/auth/google`・`POST /api/admin/auth/google` が 401 と warn のログを返すようにする。前後の PR は無い。

## 対象

- api: プロセスの `unhandledRejection`。`POST /api/auth/google`（認証不要）・`POST /api/admin/auth/google`（認証不要）
- worker: プロセスの `uncaughtException`・`unhandledRejection`
- cron: プロセスの `uncaughtException`・`unhandledRejection`
- 設計: [2-design.md](../2-design.md) の「api の unhandledRejection」「worker」「cron」「Google の code」「文書」

## 処理の流れ

### api の unhandledRejection

1. `exitOnFatalError` の引数を `unknown` にし、中で `convertThrownValueToError` で Error にする。ログを出すところを try、接続を切って送り切る処理を finally に置く

### worker

1. `uncaughtException`・`unhandledRejection` を受ける。2 回目からは何もしない
2. `process.exitCode = 1` にする
3. try の中で、`convertThrownValueToError` で Error にして error のログ（`Uncaught exception`・`Unhandled rejection`）を出す
4. finally の中で、すべての consumer の `close()` を `Promise.allSettled` で呼び、待たない
5. finally の中で、`shutdownTelemetry()` の後に `process.exit()` する
6. graceful shutdown の成功の道は `process.exit(0)` を `process.exit()` にする（致命的なエラーの後なら exit 1 のまま終わる）

### cron

1. `runTask` の中で `uncaughtException`・`unhandledRejection` を受ける。2 回目からは何もしない
2. `process.exitCode = 1` にする
3. try の中で、`convertThrownValueToError` で Error にして error のログ（`${name} uncaught exception`・`${name} unhandled rejection`）を出す
4. finally の中で、DB の切断は待たずに、`shutdownTelemetry()` の後に `process.exit()` する

### Google の code

1. client が `getToken` を呼ぶ。投げたら、`response.data.error` が `invalid_grant` の形かを Zod のスキーマで見分ける
   - `invalid_grant` なら `null` を返す
   - ほかは投げ直す（500 のまま）
2. service は `getUserInfo` が `null` なら、info のログを出して `err(unauthorizedError("Invalid authorization code"))` を返す。ユーザー・admin を引かず、トークンを発行せず、`user_logged_in` を送出しない
3. Controller は今のまま（`sendError` が warn のログと 401 を返す）

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/errors/src/error-message.ts`・`src/index.ts`・`README.md` | 変更 | 投げない `convertThrownValueToError` を足して export し、README の「投げられた値を文字列にする」に足す |
| `packages/errors/test/error-message.test.ts`・`vitest.config.ts`・`package.json` | 新規・変更 | `packages/logger` と同じ形で vitest を足し、Error・文字列・`undefined`・数値・`Object.create(null)`・取り消した Proxy を確かめる |
| `apps/api/src/index.ts` | 変更 | `unhandledRejection` の `reason as Error` をやめ、`exitOnFatalError` の中で `convertThrownValueToError` で Error にする。終える処理を finally に置く |
| `apps/worker/package.json`・`apps/cron/package.json` | 変更 | `@repo/errors` を依存に足す |
| `apps/api/src/client/google-oauth.ts` | 変更 | `getUserInfo` の戻り値を `GoogleUserInfo \| null` にし、interface の説明を直す。`invalid_grant` の形の Zod スキーマを足し、`getToken` の失敗を見分ける |
| `apps/api/src/service/auth-service.ts` | 変更 | `authenticateWithGoogle` で `null` なら 401 を返す。関数の説明に足す |
| `apps/api/src/service/admin-auth-service.ts` | 変更 | `authenticateAdminWithGoogle` で `null` なら 401 を返す。関数の説明に足す |
| `apps/api/src/controller/auth/google.ts`・`apps/api/src/controller/admin/auth/google.ts` | 変更 | `execute` の説明に、code が無効なら 401 を足す |
| `apps/api/src/controller/README.md` | 変更 | 2 つの API の行に、認可 code が無効なときは 401 を足す |
| `apps/api/test/client/google-oauth.test.ts` | 新規 | `OAuth2Client.prototype.getToken` を `vi.spyOn` で差し替えて、`invalid_grant` なら `null`、ほかは投げることを確かめる |
| `apps/api/test/service/auth-service/authenticateWithGoogle.test.ts` | 変更 | `null` のときの異常系を足す |
| `apps/api/test/service/admin-auth-service/authenticateAdminWithGoogle.test.ts` | 変更 | `null` のときの異常系を足す |
| `apps/api/test/controller/auth/google.test.ts` | 変更 | `null` のときの 401 を足す。投げたときの 500 は残す |
| `apps/api/test/controller/admin/auth/google.test.ts` | 変更 | `null` のときの 401 を足す |
| `apps/worker/src/runtime/exit-on-fatal-error.ts` | 新規 | `setupExitOnFatalError({ consumers })` |
| `apps/worker/src/index.ts` | 変更 | `setupGracefulShutdown` の隣で `setupExitOnFatalError` を呼ぶ |
| `apps/worker/src/runtime/graceful-shutdown.ts` | 変更 | 成功の道の `process.exit(0)` を `process.exit()` にし、関数の説明を直す |
| `apps/worker/CLAUDE.md` | 変更 | graceful shutdown の段落の後に、致命的なエラーのときの終え方を書く |
| `apps/cron/src/run-task.ts` | 変更 | `uncaughtException`・`unhandledRejection` の処理を足し、関数の説明を直す |
| `apps/cron/CLAUDE.md` | 変更 | 終了コードの表の「失敗」に `uncaughtException`・`unhandledRejection` を足す |

<details><summary>コード例</summary>

```ts
const googleInvalidGrantErrorSchema = z.object({
  response: z.object({
    data: z.object({
      error: z.literal("invalid_grant"),
    }),
  }),
})

let tokens: Credentials
try {
  ({ tokens } = await oauth2Client.getToken(code))
} catch (error) {
  if (googleInvalidGrantErrorSchema.safeParse(error).success) {
    return null
  }
  throw error
}
```

```ts
export const setupExitOnFatalError = (deps: { consumers: JobConsumer[] }): void => {
  let isExiting = false
  const exitOnFatalError = (message: string, uncaughtValue: unknown): void => {
    if (isExiting) return
    isExiting = true
    process.exitCode = 1
    try {
      logger.error(message, convertThrownValueToError(uncaughtValue))
    } finally {
      void Promise.allSettled(deps.consumers.map(async (consumer) => consumer.close()))
      void shutdownTelemetry().then(() => process.exit())
    }
  }
  process.on("uncaughtException", (error) => exitOnFatalError("Uncaught exception", error))
  process.on("unhandledRejection", (reason) => exitOnFatalError("Unhandled rejection", reason))
}
```

</details>

## 動作確認

### テスト

- client
  - 正常系: なし（userinfo の取得まで通す道は Controller のテストが mock で通している）
  - 異常系: `getToken` が `response.data.error` が `invalid_grant` のエラーを投げると `null` を返す。`redirect_uri_mismatch` のエラー、`response` の無い Error はそのまま投げる
- `authenticateWithGoogle`
  - 異常系: `getUserInfo` が `null` なら `{ ok: false, error: { statusCode: 401, type: "UNAUTHORIZED" } }`。`authAccountRepository.findByProvider` を呼ばず、トークンを発行せず、`user_logged_in` を送出しない
- `authenticateAdminWithGoogle`
  - 異常系: `getUserInfo` が `null` なら 401 の `UNAUTHORIZED`。`adminRepository.findByEmail` を呼ばず、トークンを発行しない
- `POST /api/auth/google`
  - 異常系: `getUserInfo` が `null` なら 401 と `{ error: any String, status_code: 401 }`。`user_logged_in` を記録しない
- `POST /api/admin/auth/google`
  - 異常系: `getUserInfo` が `null` なら 401。Redis に refresh token が残らない
- `pnpm --filter api test`・`pnpm --filter worker test`・`pnpm --filter cron test`・`pnpm lint` が通る

### 手で確かめること

足したコードはすべて消してからコミットする。

- api: `src/index.ts` の起動の後に、一時的に `setTimeout(() => { void Promise.reject("redis connection lost") }, 1000)` を足して起動する。error のログ `Unhandled rejection` の `err.message` が `redis connection lost` で、exit 1 で終わる
- worker: `src/index.ts` の起動の後に、一時的に `setTimeout(() => { throw new Error("boom") }, 1000)` を足して起動する。error のログ `Uncaught exception` が出て、exit 1 で終わる。`Promise.reject("x")` でも同じく `Unhandled rejection` と exit 1
- cron: task の中に、一時的に `setTimeout(() => { void Promise.reject("x") }, 0)` と、それより長く待つ処理を足して実行する。error のログ `cleanup-old-memos unhandled rejection` が出て、task の終わりを待たずに exit 1 で終わる
