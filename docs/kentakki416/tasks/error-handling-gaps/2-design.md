# 設計 — 致命的なエラーのログと、Google の code の失敗の扱いを直す

前提: [1-research.md](1-research.md)

## 設計

### 方針

- **致命的なエラー（要件 1〜3）:** api の `exitOnFatalError` と同じ順で終える。error のログに出す → 新しい仕事を受けなくする → OTel に送り切る → exit 1。回復は試みない。catch されなかった値は、`packages/errors` に足す投げない `convertThrownValueToError` で Error にしてから logger に渡し、ログを出すところを try、終える処理を finally に置く（1 回だけ動くようにするフラグを立てた後で `String()` やログの書き込みが投げると、その例外は 2 回目として捨てられ、ログも exit もせずに動き続けるため。PR #214 の 2 回目のセルフレビューで足した）
- **Google の code（要件 4）:** `invalid_grant` を値に変えるのは、投げた場所に一番近い client（`GoogleOAuthClient`）にする。client は `invalid_grant` のときだけ `null` を返し、ほかの失敗は今までどおり投げる。service は `null` を 401 の業務エラー（D1）にして返し、Controller はほかの業務エラーと同じく `sendError` で返す（warn のログ）。Service と Controller は catch しないという api の決まりのままにする

例外にしてよい条件: Google の失敗のうち、利用者の操作で起きるもの（`invalid_grant`）だけを 4xx にする。設定の誤り（`redirect_uri_mismatch`・`invalid_client`）と、userinfo の取得の失敗は 500 のままにする。

### api の unhandledRejection（要件 1）

`apps/api/src/index.ts` の `unhandledRejection` のハンドラで、`reason as Error` をやめ、`exitOnFatalError` の中で `convertThrownValueToError` で Error にする。`String(undefined)` は `"undefined"` なので、値を渡さずに reject されたことも message に残る。

### worker（要件 2）

新しく `apps/worker/src/runtime/exit-on-fatal-error.ts` を作り、`setupExitOnFatalError({ consumers })` を export する。`src/index.ts` で `setupGracefulShutdown` の隣で呼ぶ。

1. `uncaughtException`・`unhandledRejection` を登録する。2 回目からは何もしない（api と同じく、ログを出すこと自体が例外を起こす壊れ方でも止まるように）
2. error のログ（`Uncaught exception`・`Unhandled rejection`）を出す
3. `process.exitCode = 1` にする
4. すべての consumer の `close()` を呼び、待たない（D2）。呼んだ時点で新しいジョブを取らなくなる。`close()` の reject で次の `unhandledRejection` が来ないよう、`Promise.allSettled` で受ける
5. `shutdownTelemetry()` で送り切ってから `process.exit()` する

graceful shutdown の途中で致命的なエラーが来ても exit 1 で終わるよう、`graceful-shutdown.ts` の成功のときの `process.exit(0)` を `process.exit()` にし、終了コードを `process.exitCode` に寄せる（cron の `runTask` と同じ書き方）。

```mermaid
flowchart TD
    A[uncaughtException / unhandledRejection] --> B{2 回目以降か}
    B -- はい --> Z[何もしない]
    B -- いいえ --> C[error のログ]
    C --> D[exitCode = 1]
    D --> E[consumer.close を呼ぶ・待たない]
    E --> F[shutdownTelemetry]
    F --> G[process.exit]
```

### cron（要件 3）

`apps/cron/src/run-task.ts` の `runTask` の中で、SIGTERM・SIGINT の隣に `uncaughtException`・`unhandledRejection` を登録する。

1. 2 回目からは何もしない
2. error のログ（`${name} uncaught exception`・`${name} unhandled rejection`）を出す
3. `process.exitCode = 1` にする
4. DB の切断は待たない（D2）
5. `shutdownTelemetry()` で送り切ってから `process.exit()` する

task がその後に終わっても、`runTask` の最後の `process.exit()` が `process.exitCode`（1）を使うので、成功の 0 にはならない。シグナルを受けたときは、今までどおりシグナルの終了コードで終える。

### Google の code（要件 4）

| API | 今 | 変えた後 |
|---|---|---|
| `POST /api/auth/google` | `invalid_grant` で 500、error のログ（`Unhandled exception`） | 401（D1）、warn のログ（`API business error`、type `UNAUTHORIZED`）。`user_logged_in` は記録しない |
| `POST /api/admin/auth/google` | 同じく 500 | 同じく 401。refresh token を保存しない |

レスポンスの形は今の `ErrorResponse`（`{ error, status_code }`）のまま。`error` は `"Invalid authorization code"`（D1）。

```mermaid
sequenceDiagram
    participant C as Controller
    participant S as Service
    participant G as GoogleOAuthClient
    participant Go as Google
    C->>S: authenticateWithGoogle(code)
    S->>G: getUserInfo(code, redirectUri)
    G->>Go: getToken(code)
    Go-->>G: 400 invalid_grant（GaxiosError）
    G-->>S: null
    S-->>C: err(unauthorizedError)
    C-->>C: sendError（warn のログ・401）
```

- `IGoogleOAuthClient.getUserInfo` の戻り値を `Promise<GoogleUserInfo | null>` にし、説明に「Google が code を `invalid_grant` で拒んだとき（期限切れ・使用済み・不正な code）は null を返す」と書く
- `invalid_grant` は、`GaxiosError` の形（`response.data.error`）を Zod のスキーマで見分ける。`GaxiosError` は google-auth-library から export されておらず、gaxios を直接の依存に足して `instanceof` で見分けると、google-auth-library が使う gaxios と版がずれたときに見分けられなくなるため。スキーマは外部が決める形なので、client のファイルに置く
- `authenticateWithGoogle`・`authenticateAdminWithGoogle` は、`null` なら info のログを出して `err(unauthorizedError(...))` を返す（`authenticateAdminWithGoogle` が 403 の前に info のログを出しているのに合わせる）

<details><summary>真似る実装（3 件）</summary>

| # | 場所 | 何を真似るか |
|---|---|---|
| C1 | `apps/api/src/index.ts:260` | 致命的なエラーで終える順と、1 回目だけ動かす書き方 |
| C2 | `apps/cron/src/run-task.ts:67` | `process.exitCode` に終了コードを寄せて、最後に引数なしの `process.exit()` を呼ぶ書き方 |
| C3 | `apps/api/src/service/admin-auth-service.ts:35` | 業務エラーを返す前に info のログを出す書き方 |

</details>

### 文書

| 文書 | 直すこと |
|---|---|
| `apps/worker/CLAUDE.md` | graceful shutdown の段落の後に、致命的なエラー（`uncaughtException`・`unhandledRejection`）のときは新しいジョブの取得を止め、処理中のジョブを待たずに、送り切ってから exit 1 で終えることを書く（D2 の回答に合わせる） |
| `apps/cron/CLAUDE.md` | 終了コードの表の「失敗」の行に、`uncaughtException`・`unhandledRejection` を足す |
| `apps/api/src/controller/README.md` | `POST /api/auth/google`・`POST /api/admin/auth/google` の行に、認可 code が無効なときの status（D1）を書く |

### 観点

| 観点 | どうするか |
|---|---|
| 画面 | 対象外（web・admin の Route Handler は、api が 2xx 以外なら status で分けずに同じサインイン失敗の画面に戻す。admin の 403 は変わらない） |
| API | `POST /api/auth/google`・`POST /api/admin/auth/google` で、`invalid_grant` のときだけ 500 → 401（D1）。リクエストとレスポンスのスキーマは変えない |
| テーブル | 対象外（DB を変えない） |
| 処理の流れ | 上の各節 |
| 自動リトライ | worker の処理中のジョブは、exit の後に lock が切れると BullMQ が stalled として待ちに戻し、もう一度処理する（D2）。`getToken` は 400 をリトライしない |
| 冪等性 | worker のジョブは冪等にする決まり（`apps/worker/CLAUDE.md`）なので、stalled で 2 回処理されても壊れない |
| 同時実行 | 致命的なエラーの処理は 1 回目だけ動く。graceful shutdown・シグナルの途中で来ても、終了コードは 0 にならない |
| 権限 | 対象外（無効な code でトークンを発行しないのは今と同じ） |
| 失敗したとき | `shutdownTelemetry()` は送り切るのを 5 秒で打ち切る（今のまま）ので、送れなくても exit する |
| 既存データの移行 | 対象外 |
| ログと監視 | `invalid_grant` が error（`Unhandled exception`）から warn（`API business error`）に変わり、error のアラートから外れる。worker・cron の致命的なエラーが、stderr のスタックだけでなく logger の error のログと OTel に出る。Error でない値で reject されたとき、その値が message に入る |
| リリースと戻し方 | api・worker・cron をそれぞれデプロイする。戻すときは PR を revert する。DB と API のスキーマは変えないので、順番は問わない |
| テスト | 下の節 |

### テスト

| 対象 | 種類 | 確かめること |
|---|---|---|
| `GoogleOAuthClient.getUserInfo` | ユニット（新規。`google-auth-library` の `OAuth2Client` を `vi.mock`） | `getToken` が `response.data.error` が `invalid_grant` のエラーを投げると `null` を返す。`redirect_uri_mismatch` のエラーと、`response` を持たないエラーはそのまま投げる |
| `authenticateWithGoogle` | ユニット | `getUserInfo` が `null` なら 401 の `UNAUTHORIZED` を返し、ユーザーを引かず、トークンを発行せず、`user_logged_in` を送出しない。投げたときは今までどおり伝わる |
| `authenticateAdminWithGoogle` | ユニット | `getUserInfo` が `null` なら 401 の `UNAUTHORIZED` を返し、admins を引かず、トークンを発行しない |
| `POST /api/auth/google` | インテグレーション | `getUserInfo` が `null` なら 401 と `{ error, status_code: 401 }`、`user_logged_in` を記録しない。投げたときの 500 のテストは残す |
| `POST /api/admin/auth/google` | インテグレーション | `getUserInfo` が `null` なら 401、Redis に refresh token が残らない |
| api・worker・cron の致命的なエラー | 手で確かめる | 一時的に `setTimeout(() => { throw … })` と `Promise.reject("文字列")` を足して起動し、error のログ（message に値が入る）と exit 1 を見る。足したコードは消す |

### やらないこと

| やらないこと | 理由 | 着手するきっかけ |
|---|---|---|
| 既存の `value instanceof Error ? value : new Error(String(value))` の 12 か所（api の middleware・worker の graceful shutdown・cron の task の失敗・queue・data-warehouse・events）を `convertThrownValueToError` に置き換える | どこもフラグの後ではないので、`String()` が投げても例外は呼び出し元か Express のエラーハンドラ・致命的なエラーの処理に届き、捨てられない。今回と関係ない差分が増える | errors を直す PR |
| `redirect_uri_mismatch`・`invalid_client` を 4xx にする | 利用者の操作ではなく設定の誤りで起きるので、500 と error のログでアラートに載せたい | — |
| userinfo の取得の失敗を 4xx にする | token を受け取った直後の失敗で、利用者の入力が原因ではない | — |
| web・admin の Route Handler を直す | api が 500 から 401 に変わっても、同じサインイン失敗の画面に戻る | 無効な code のときに別の文言を出したくなったとき |
| 致命的なエラーの処理のユニットテストを書く | プロセス全体に効く登録で、api の `exitOnFatalError` にもテストが無い。手で確かめる | 処理の分岐が増えたとき |

## PR の分け方

依頼のとおり 1 つにする。

| PR | 作るもの | 前提の PR |
|---|---|---|
| 1 | api・worker・cron: 致命的なエラーのログと終え方を直し、Google の `invalid_grant` を 401 にする | — |

## 質問

### D1 — Google の code が無効なとき、どの status で返すか

`invalid_grant`（期限切れ・使用済み・不正な code）のとき、`POST /api/auth/google` と `POST /api/admin/auth/google` が返す status と `error` の文言。web・admin の画面は、どちらでも同じサインイン失敗の画面に戻る（status で分けていない）。mobile はこの API を呼んでいない。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 401 `UNAUTHORIZED`、`"Invalid authorization code"` **（推奨）** | 無効な refresh token（401 `"Invalid refresh token"`）と同じ扱いになり、「認証に失敗した」と読める | 401 を「access token が切れた」と読んで token の更新に回すクライアントがあると、意図しない更新が走る（今の web・admin はこの API の応答で更新しない） |
| b | 400 `BAD_REQUEST`、`"Invalid authorization code"` | Google の応答（400 `invalid_grant`）と同じ。401 を token の更新に回すクライアントの処理に乗らない | リクエストの形の誤り（スキーマ違反の 400）と status でも type でも区別できない。refresh token の無効（401）と揃わない |

> **推奨は a。** 渡された資格情報（code・refresh token）が使えないときの status を、api の中で 401 に揃えるため。

**回答**: a（2026-12-31）

### D2 — 致命的なエラーのとき、処理中のもの（worker のジョブ・cron の DB の切断）を待つか

worker の graceful shutdown は、SIGTERM で処理中のジョブが終わるのを待ってから閉じる。致命的なエラーのときに同じく待つかどうか。api の `exitOnFatalError` は、処理中のリクエストを待たずに接続を切っている。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 待たない。worker は新しいジョブの取得だけ止め、cron は DB の切断を待たずに、送り切ったら exit 1 **（推奨）** | 壊れたかもしれない状態で処理を続けない（Node のドキュメントも安全でないとしている）。待つ処理が止まって exit しない、ということが起きない。api と同じ | worker の処理中のジョブは、lock が切れる 30 秒後まで再処理されず、同じジョブが 2 回処理される（冪等なので壊れない）。同じジョブで毎回落ちると、2 回目の stalled でそのジョブは失敗になる |
| b | 待つ。worker は処理中のジョブの完了と接続の切断を、cron は DB の切断を待ってから exit 1 | 処理中のジョブが最後まで終わることが多く、再処理が減る | 壊れたかもしれない状態でジョブを処理し続ける。待つ処理が止まると、ECS の stopTimeout まで exit せず、その間ログも送れない。cron は止まったクエリを待ち続けることがある |

> **推奨は a。** 致命的なエラーの後は状態を信用できないので、処理を続けずに終え、ジョブの冪等性と BullMQ の stalled の再処理に任せる。api と同じ考え方にそろう。

**回答**: a（2026-12-31。api と揃うのがよい）
