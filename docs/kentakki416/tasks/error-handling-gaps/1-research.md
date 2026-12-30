# 調査 — 致命的なエラーのログと、Google の code の失敗の扱いを直す

- 確かめたリビジョン: project-template `origin/main`（`d7b16a31`、2026-12-30）

## 要件

1. api の `unhandledRejection` で、Error でない値（文字列・`undefined` など）で reject されても、その値が error のログに残る
2. worker は、どこでも catch されなかった throw・reject（`uncaughtException`・`unhandledRejection`）を、logger の error のログに残し（OTel にも送り）、exit 1 で終える
3. cron も 2 と同じにする
4. Google の認可 code が期限切れ・使い回しで交換できないとき、`POST /api/auth/google` と `POST /api/admin/auth/google` は 4xx を返し、ログは warn にする
5. 1〜4 を 1 つの PR で出す

<details><summary>元の文</summary>

解説ページ（Node.js のエラーハンドリング）の「コードを読んで気づいたこと」を受けた依頼（2026-12-30）:

> unhandledRejection は reason as Error で受けている。文字列などで reject されると、logger.error は error.message と error.stack を読むので、理由がログに残らない。unhandledExceptionHandler と同じく reason instanceof Error ? reason : new Error(String(reason)) で包むと残る。
> worker と cron は uncaughtException・unhandledRejection を登録していない。job・task の await の鎖の中の失敗は BullMQ と runTask が catch するので困らない。鎖の外の失敗は Node の既定の動き（stderr にスタックを出して exit 1）になり、logger と OTel を通らない。
> Google の認可 code の期限切れ・使い回しは、500 と error ログになる。利用者の操作で起きうる失敗なので、4xx と warn にするかは検討の余地がある（前の「4xx にしたい外部の失敗は、境界で値に変える」）。
>
> 上記の３つは１つのPRで良いので、対応して

</details>

## 今の実装

### 範囲

- api: プロセスの `uncaughtException`・`unhandledRejection` を受けて終える処理（`exitOnFatalError`）。Google でログインする `POST /api/auth/google`（利用者）と `POST /api/admin/auth/google`（admin）。どちらも service から `GoogleOAuthClient.getUserInfo` を呼び、認可 code を token に換えてからユーザー情報を取る
- worker: 起動の処理と、SIGTERM・SIGINT で閉じる graceful shutdown。`uncaughtException`・`unhandledRejection` は登録していない
- cron: task を 1 回実行して exit する `runTask`。SIGTERM・SIGINT は登録しているが、`uncaughtException`・`unhandledRejection` は登録していない
- web・admin: Google のサインインから戻ったリクエストを受け、api の Google ログインを呼ぶ Route Handler

### 挙動

| 条件 | 起きること | 出典 |
|---|---|---|
| api で、Error で reject され、どこでも catch されない | `exitOnFatalError` が error のログに message と stack を出し、接続を切り、OTel に送り切って exit 1 | C1, C2 |
| api で、文字列で reject され、どこでも catch されない | `reason as Error` で logger に渡すので、ログの `err` が `{}` になり、reject の値が残らない。exit 1 は同じ | C1, C3、テストで確認: pino の logger の `error` に文字列を Error として渡すと `err: {}` になった |
| api で、値を渡さずに reject（`undefined`）され、どこでも catch されない | ログに `err` の項目そのものが出ない | C1, C3、テストで確認: `undefined` を渡すと `err` が出なかった |
| worker で、ジョブの処理（await の鎖の中）で throw | BullMQ がジョブを失敗にし、リトライが残っていれば warn、残っていなければ error のログを出す | C5 |
| worker・cron で、await の鎖の外で throw・reject（タイマー・イベントのリスナ・await しない Promise） | Node の既定の動きで、stderr にスタックを出して exit 1。logger と OTel を通らない。worker の graceful shutdown（ジョブの完了を待つ・接続を閉じる）も動かない | C4, C6、テストで確認: ハンドラを登録しない Node で、`Promise.reject()` だけのスクリプトは exit 1 で落ちた |
| cron で、task の中（await の鎖の中）で throw | `runTask` の catch が error のログを出し、終了コードを 1 にして、OTel に送り切ってから exit | C7 |
| `POST /api/auth/google` で、Google が code を `invalid_grant` で拒む | `getToken` が投げたものを Service・Controller は catch せず、`unhandledExceptionHandler` が error のログ（`Unhandled exception`）と 500 を返す | C8, C9, C11、テストで確認: Google を真似たローカルのサーバーが 400 `invalid_grant` を返すと、`getToken` は `GaxiosError` を投げた |
| `POST /api/admin/auth/google` で、同じく `invalid_grant` | 同じく 500 と error のログ | C10, C11 |
| userinfo の取得が 2xx 以外・userinfo の形が想定外 | client が投げ、500 と error のログ | C8 |
| web の Google の callback で、api が 2xx 以外を返す | サインイン画面に `error=auth_failed` で戻す。status の値で分けない | C12 |
| admin の Google の callback で、api が 403 を返す | サインイン画面に `error=not_admin` で戻す。403 以外の 2xx 以外は `auth_failed` | C13 |
| api の refresh token が無効 | 401（`unauthorizedError("Invalid refresh token")`）と warn のログ | C14 |

`invalid_grant` が 500 になることは、テストでも前提になっている（利用者の Controller のテストは `getUserInfo` が投げると 500、Service のテストは例外がそのまま伝わる）（C15）。mobile は Google ログインの API を呼んでいない。

<details><summary>コード・ドキュメント（15 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C1 | `apps/api/src/index.ts:276` | `unhandledRejection` の `reason` を `reason as Error` で `exitOnFatalError` に渡す |
| C2 | `apps/api/src/index.ts:260` | `exitOnFatalError`: 1 回目だけ動き、error のログ → `server.close()`・`closeAllConnections()` → `shutdownTelemetry()` → exit 1 |
| C3 | `packages/logger/src/pino-logger.ts:77` | `error` に渡された値の `message` と `stack` を `err` に入れる。console・winston の logger も同じく `message` と `stack` を読む |
| C4 | `apps/worker/src/runtime/graceful-shutdown.ts:49` | SIGTERM・SIGINT だけを登録する。consumer を閉じる（処理中のジョブを待つ）→ 記録を止める → 切断 → 送り切る → exit 0 |
| C5 | `packages/queue/src/bullmq/queue.ts:108` | ジョブの失敗を、リトライが残っていれば warn、残っていなければ error のログにする |
| C6 | `apps/cron/src/run-task.ts:62` | SIGTERM・SIGINT だけを登録する |
| C7 | `apps/cron/src/run-task.ts:67` | task の失敗を catch して error のログを出し、`process.exitCode = 1` にして、送り切ってから `process.exit()` |
| C8 | `apps/api/src/client/google-oauth.ts:47` | `getToken` で code を token に換え、userinfo を取り、Zod で検証する。失敗はすべて throw |
| C9 | `apps/api/src/service/auth-service.ts:61` | `getUserInfo` を catch せずに呼ぶ |
| C10 | `apps/api/src/service/admin-auth-service.ts:33` | `getUserInfo` を catch せずに呼ぶ |
| C11 | `apps/api/src/middleware/unhandled-exception-handler.ts:58` | 想定外の例外を error のログに出し、500 を返す |
| C12 | `apps/web/src/app/api/auth/callback/google/route.ts:62` | api が 2xx 以外なら `auth_failed` |
| C13 | `apps/admin/src/app/api/auth/callback/google/route.ts:58` | api が 403 なら `not_admin`、ほかの 2xx 以外は `auth_failed` |
| C14 | `apps/api/src/service/auth-service.ts:163` | 無効な refresh token を 401 の業務エラーで返す |
| C15 | `apps/api/test/controller/auth/google.test.ts:185`、`apps/api/test/service/auth-service/authenticateWithGoogle.test.ts:194` | `getUserInfo` が投げると 500、Service は例外を伝える、を確かめるテスト |

</details>

### ライブラリと外部サービス

| もの | バージョン | わかったこと | 出典 |
|---|---|---|---|
| google-auth-library | 10.5.0（gaxios 7.1.3） | `getToken` は token のエンドポイントが 2xx 以外を返すと `GaxiosError` を投げる。`response.status` と `response.data`（エンドポイントが返した JSON）を持ち、`message` は `data.error` の値になる。400 ではリトライしない | C16、テストで確認: ローカルのサーバーで 400 `invalid_grant`・400 `redirect_uri_mismatch`・401 `invalid_client` を返すと、どれも `GaxiosError` で、`response.data.error` にその値が入り、要求は 1 回だった |
| google-auth-library | 10.5.0 | `GaxiosError` は google-auth-library の入口から export されていない。`instanceof` で見分けるには gaxios を直接の依存に足す必要がある | テストで確認: `require("google-auth-library").GaxiosError` は `undefined` だった |
| OAuth 2.0 の token エンドポイント | RFC 6749 | 認可 code が無効・期限切れ・失効・使用済み・別の client のもの・redirect_uri が合わないときは 400 `invalid_grant`。client の認証の失敗は `invalid_client` | C17 |
| BullMQ | 6.9.3 | `Worker.close()` は呼んだ時点で新しいジョブを取らなくなり、処理中のジョブが終わるのを待ってから resolve する。プロセスが終わって lock（`lockDuration` 30 秒）が切れた処理中のジョブは、stalled として待ちに戻り、もう一度処理される（`maxStalledCount` 1 回まで） | C18 |
| Node | 25.7.0 | `uncaughtException`・`unhandledRejection` を登録すると、Node は自分では exit しない。登録しないと、どちらも stderr にスタックを出して exit 1 | テストで確認: 登録したスクリプトは throw の後も動き続け、登録しないスクリプトは exit 1 で落ちた |

<details><summary>コード・ドキュメント（3 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C16 | `node_modules/.pnpm/google-auth-library@10.5.0/node_modules/google-auth-library/build/src/auth/oauth2client.js:180` | `getTokenAsync`: token のエンドポイントに POST し、`transporter.request` の結果をそのまま返す |
| C17 | https://datatracker.ietf.org/doc/html/rfc6749#section-5.2 | token のエンドポイントのエラーの応答と `error` の値 |
| C18 | `node_modules/.pnpm/bullmq@6.9.3_…/node_modules/bullmq/dist/cjs/classes/worker.js:794` | `close(force = false)`: `closing` を立て、`force` でなければ処理中のジョブを待つ。既定値は `lockDuration: 30000`・`maxStalledCount: 1`（同じファイルの 43 行目） |

</details>

### 未確認のこと

- 本物の Google の token エンドポイントが、期限切れ・使い回しの code に返す JSON。期限切れの本物の code を用意できないので、RFC の `invalid_grant` の形を返すローカルのサーバーで確かめた
- 本番で `invalid_grant` がどれくらい起きているか（本番のログを見られないため）

## 質問

なし
