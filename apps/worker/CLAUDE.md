# apps/worker

BullMQ からジョブを取り出して処理する常駐型 worker。本番は ECS Service / Kubernetes Deployment を想定。

## 設計の核: Queue 実装を差し替え可能にする

**ジョブハンドラ（`src/jobs/*.ts`）は `@repo/queue` が公開する抽象（`JobProcessor<T>` / `JobMessage<T>`）しか知らない。** BullMQ の `Job` / `Worker` 型を直接 import してよいのは `packages/queue/src/bullmq/` だけで、worker は `src/index.ts` で作った `QueueConnection`（queue の実装の `type` と、その実装がつなぐ client）を、`@repo/queue` の factory（`createJobConsumer`・`createJobCountsRecorder`）に渡して作る。

SQS / Cloud Tasks / pg-boss 等へ乗り換えるときは `packages/queue` に同じ interface の実装を足して factory の `type` を増やし、`src/index.ts` の `QueueConnection` を替える。`src/workers/` とジョブハンドラは変えない。**積む側（api）の `QueueConnection` も同じ PR で替える**（理由は [`@repo/queue`](../../packages/queue/README.md#設計思想)）。

## 含まれる Worker

| Queue 名 | ジョブ型 | 処理内容 |
| --- | --- | --- |
| `process-memo` | `ProcessMemoJobData = { memoId: number }` | memo を id で fetch してログ出力（メール送信 / 通知などに差し替える起点） |
| `track-event` | `TrackEventJobData = { events: [...] }` | 行動イベントをデータウェアハウスへ一括 INSERT。1 ジョブに複数イベントが入る |

## Commands

```bash
pnpm dev    # tsx watch で起動
pnpm test   # Vitest（DB / Redis を mock するので DB / Redis 不要）
```

## レイヤード設計のルール

参考実装: `src/jobs/process-memo.ts` / `src/workers/process-memo-worker.ts` / `src/index.ts`。

- **`jobs/<name>.ts`**: 純粋関数（`(repo) => JobProcessor<T>` の factory）。**BullMQ や ioredis を直接 import しない**
- **`workers/<name>-worker.ts`**: `src/index.ts` から受け取った `QueueConnection` を `@repo/queue` の `createJobConsumer` に渡し、ジョブハンドラを結線するだけ。どの queue の実装かは知らない
- **`repository/`**: interface は `repository/<name>.ts`、DB の実装は `repository/drizzle/`。interface の引数・戻り値は、`@repo/domain` の型か、それから `Pick` / `Omit` で作った型にする。domain に無い項目だけの入力（更新の入力など）と素の値（id などの数値・文字列）は、その場で書いてよい。書き込み先が形を決めるもの（ClickHouse に入れる行など）は外部が決める形で、domain の型から作らずに書き込み先に合わせて書く（置き場所はルートの `CLAUDE.md` の「型の置き場所」）。Drizzle の型は実装クラスの内側に閉じる（`@repo/eslint-config/db-boundary` が lint で強制。限界は `packages/eslint-config/README.md`）
- **`src/index.ts`**: 接続生成 → Repository インスタンス化 → Worker 起動 → graceful shutdown と致命的なエラーの処理の登録。**どのデータウェアハウスと queue の実装を使うかを決めるのはここだけ**（`createDataWarehouse({ type: "clickhouse", ... })`・`QueueConnection` の `type`）

Repository の interface は api / cron と共有しない（理由はルートの `CLAUDE.md` の「置き場所の決め方」）。業務が決める形の型は `@repo/domain` で共有する。

## 冪等性は必須

**ジョブハンドラは、同じジョブが何度実行されても DB が壊れない設計にする**（理由は [README](./README.md#同じジョブが何度届いても壊れない)）。

- read-only 処理は自然に冪等
- write は upsert / 既処理フラグ / 決定的キーでの dedupe で冪等化する
- exactly-once が必要なら DB 側で transactional outbox を組む（worker 単体では実現できない）

`src/runtime/graceful-shutdown.ts` は SIGTERM/SIGINT で全 `JobConsumer.close()`（in-flight ジョブの完了を待つ）→ queue のジョブの数の記録を止める → DB/Redis 切断 → トレース・ログ・メトリクスを送り切る（5 秒まで）→ exit 0。1 ジョブの最大処理時間が、ECS のタスク定義の `stopTimeout`（`infra/terraform` で指定していないので、Fargate の既定の 30 秒）から送り切るのを待つ 5 秒を引いた時間を超えないよう設計する。

`src/runtime/exit-on-fatal-error.ts` は、どこでも catch されなかった throw・reject（`uncaughtException`・`unhandledRejection`）で error のログを出し、全 `JobConsumer.close()` を始める（新しいジョブを取らない）→ トレース・ログ・メトリクスを送り切る → exit 1。in-flight ジョブの完了と DB/Redis の切断は待たないので、処理中だったジョブは lock が切れた後に BullMQ が待ちに戻して処理し直す（ここでも冪等であることに頼る）。graceful shutdown の途中で来ても exit 1 で終える。

## 環境変数

| 変数 | 必須 | デフォルト | 説明 |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | - | DB の接続文字列 |
| `DATABASE_REPLICA_URL` | no | - | read replica の接続文字列。指定すると read を replica に振る |
| `DATA_WAREHOUSE_TYPE` | no | `clickhouse` | `clickhouse` / `none`。`none` は何も書き込まない実装になる |
| `DATA_WAREHOUSE_URL` | `DATA_WAREHOUSE_TYPE === "clickhouse"` で必須 | - | データウェアハウスの接続 URL。**技術名を入れていない**のはバックエンドを差し替えても env を変えずに済ませるため |
| `DATA_WAREHOUSE_DATABASE` | no | `project_template` | DB 名 |
| `DATA_WAREHOUSE_USER` | no | `default` | ユーザー名 |
| `DATA_WAREHOUSE_PASSWORD` | no | `password` | パスワード |
| `REDIS_URL` | yes | - | BullMQ 用 Redis |
| `NODE_ENV` | no | `development` | `development` / `test` / `production` |
| `LOGGER_TYPE` | no | `pino` | `pino` / `winston` / `console` / `silent` |
| `LOG_LEVEL` | no | `info` | `debug` / `info` / `warn` / `error` |
| `WORKER_CONCURRENCY` | no | `10` | queue ごとの同時実行ジョブ数（worker 全体の上限ではない） |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | no | - | OTLP の送り先。無ければ OTel の SDK を起動しない（`@repo/otel`） |
| `OTEL_SDK_DISABLED` | no | `false` | `true` なら endpoint があっても OTel の SDK を起動しない |
| `TELEMETRY_LOG_LEVEL` | no | `warn` | OTLP で送るログの最低のレベル。stdout に出すログと、SDK 自身のログ（`OTEL_LOG_LEVEL`）には効かない |
| `SERVICE_VERSION` | no | - | OTel の `service.version` に入れる値。デプロイしたイメージには deploy の workflow がイメージのタグを入れ、ローカルでは無い |

### データウェアハウスを持たない環境

`DATA_WAREHOUSE_TYPE=none` にすると何も書き込まない実装が DI され、行動イベントの
insert がスキップされる（ジョブは成功扱いで completed になる）。AWS では Terraform の
`enable_data_warehouse = false` の環境（既定は dev / min）がこの設定になる。分析価値の無い環境の
ために ClickHouse を持たないための逃げ道。

**イベントを記録する環境で `none` にしてはいけない。** 呼び出し側から見ると insert は成功するので、
設定を間違えるとイベントが無言で消える。気付けるように insert のたびに
`data warehouse is disabled, skipped insert` を debug ログに出している。

## 新 Queue の追加

`process-memo` 一式（`packages/queue/src/jobs/process-memo.ts` / `src/jobs/process-memo.ts` / `src/workers/process-memo-worker.ts`）をコピーして名前を変えるのが早い。手順:

1. `packages/queue/src/jobs/<name>.ts` に queue 名と Job 型を定義し、`jobs/index.ts` で re-export
2. `src/jobs/<name>.ts` に純粋ハンドラを書く（`@repo/queue` の型だけ import）
3. `src/workers/<name>-worker.ts` で、受け取った `QueueConnection` を `createJobConsumer` に渡して結線する
4. `src/index.ts` の `consumers` 配列に追加する
5. `src/const/index.ts` の `QUEUE_NAMES` に queue 名を足す。この一覧の queue だけ、状態ごとのジョブの数（滞留）をメトリクスに記録する。トレースとジョブの完了数・失敗数は `@repo/queue` が記録するので、ほかに足すものは無い

enqueue 側（api 等）は `createJobQueue` で作って `enqueue(data)` するだけ。
