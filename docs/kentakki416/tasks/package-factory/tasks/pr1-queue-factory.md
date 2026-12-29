# PR 1 — queue: 積む側・処理する側・ジョブの数の記録の factory を足す

## 何をするか

`@repo/queue` に `createJobQueue`・`createJobConsumer`・`createJobCountsRecorder` を足し、BullMQ の実装（`BullMQJobQueue`・`startBullMQWorker`・`startJobCountsRecorder`）を export しないようにする。api・worker は factory だけを使う。PR 2 は、この PR の `createJobQueue` を使って events の factory に queue を渡す。

## 対象

- package: `@repo/queue`
- app: api（行動イベントの queue を作るところ）、worker（consumer と、ジョブの数の記録を作るところ）
- 設計: [2-design.md の「queue」](../2-design.md#queue)

## 処理の流れ

1. `src/types.ts` を `src/types/` に分ける（積む側は `job-queue.ts`、処理する側は `job-consumer.ts`、ジョブの数の記録は `job-counts-recorder.ts`）。`bullmq/job-counts-recorder.ts` の `JobCountsRecorder` を `types/job-counts-recorder.ts` に移す。`bullmq/` とテストは `../types/<ファイル>` から import する。`types/index.ts` は置かない
2. `src/types/queue-connection.ts` に、使う実装と client をまとめた `QueueConnection`（`{ redis: Redis, type: "bullmq" }`）を足す。`src/create-job-queue.ts`・`src/create-job-consumer.ts`・`src/create-job-counts-recorder.ts` を足す。どれも config を、実装に依らない値に `QueueConnection` を `&` で足した型にし、switch で BullMQ の実装を呼ぶ。実装（`bullmq/`）の名前・引数・中身は変えない
3. `src/index.ts` の `export *` をやめ、factory・config の型・`QueueConnection`・interface の型（`EnqueueOptions`・`JobConsumer`・`JobCountsRecorder`・`JobMessage`・`JobProcessor`・`JobQueue`）・ジョブの定義（`./jobs`）だけを名前で export する。`StartWorkerOptions` は export しない
4. worker の `src/index.ts` で、Redis の client を作った直後に `const queueConnection: QueueConnection = { redis, type: "bullmq" }` を作る。`type: "bullmq"` を書くのは、ここと api の `src/index.ts` だけにする
5. worker の `src/workers/process-memo-worker.ts`・`track-event-worker.ts` は `queueConnection` を受け取り、`createJobConsumer({ ...queueConnection, concurrency, processor, queueName })` を呼ぶ
6. worker の `src/index.ts` の `startJobCountsRecorder(redis, { … })` を `createJobCountsRecorder({ ...queueConnection, intervalMs, queueNames })` に替える。OTel の SDK を起動しているときだけ作るのは変えない
7. api の `src/index.ts` で同じく `queueConnection` を作り、`new BullMQJobQueue(redis, TRACK_EVENT_QUEUE_NAME)` を `createJobQueue<TrackEventJobData>({ ...queueConnection, queueName: TRACK_EVENT_QUEUE_NAME })` に替える（`QueueEventTracker` に渡すのは PR 2 まで今のまま）
8. 文書を直す（「変えるファイル」）

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/queue/src/types/job-queue.ts`・`job-consumer.ts`・`job-counts-recorder.ts` | 新規 | `src/types.ts` の型を役割ごとに移し、`types.ts` は消す。`job-counts-recorder.ts` には `JobCountsRecorder` を足す |
| `packages/queue/src/bullmq/job-counts-recorder.ts` | 変更 | `JobCountsRecorder` の定義を消し、`../types/job-counts-recorder` から import する |
| `packages/queue/src/bullmq/queue.ts` | 変更 | `../types/job-queue`・`../types/job-consumer` から import する |
| `packages/queue/src/bullmq/index.ts` | 変更 | `JobCountsRecorder` の re-export を消す（テストが `../src/bullmq` から実装を import するので、ファイルは残す） |
| `packages/queue/src/types/queue-connection.ts` | 新規 | `QueueConnection` |
| `packages/queue/src/create-job-queue.ts` | 新規 | `JobQueueConfig` と `createJobQueue<T>` |
| `packages/queue/src/create-job-consumer.ts` | 新規 | `JobConsumerConfig<T>` と `createJobConsumer<T>`。説明コメントに「作った時点でジョブの取り出しを始める」と書く |
| `packages/queue/src/create-job-counts-recorder.ts` | 新規 | `JobCountsRecorderConfig` と `createJobCountsRecorder`。説明コメントに「作った時点で記録を始める」と書く |
| `packages/queue/src/index.ts` | 変更 | 名前を並べて export する（バレルはファイル名順） |
| `packages/queue/README.md` | 変更 | 設計思想の「組み立ては各 app に任せる」を「積む側・処理する側・ジョブの数の記録で factory を分け、`type` ごとに要る client（BullMQ なら Redis）を config で受け取る」に書き直す。分け方の型の行は `types/` にし、BullMQ の実装の行は「index から export しない」を足す。どの実装を使うかは各 app の起動の処理で 1 回だけ決め、積む側と処理する側を同じ実装にすることを足す。使い方の例を、`QueueConnection` を渡す `createJobQueue` に直す |
| `apps/worker/src/workers/process-memo-worker.ts`・`track-event-worker.ts` | 変更 | `queueConnection` を受け取り、`createJobConsumer` を呼ぶ |
| `apps/worker/src/index.ts` | 変更 | `queueConnection` を作り、worker の結線と `createJobCountsRecorder` に渡す |
| `apps/api/src/index.ts` | 変更 | `queueConnection` を作り、`createJobQueue` に渡す |
| `apps/worker/CLAUDE.md` | 変更 | 「`workers/<name>-worker.ts`: Queue 実装とジョブハンドラを結線する」を「`createJobConsumer` でジョブハンドラを結線する」に、新 Queue の追加の手順 3 の `startBullMQWorker` を `createJobConsumer` に、「enqueue 側は `BullMQJobQueue` を作って」を「`createJobQueue` で作って」に直す |
| `docs/tech-stack/bullmq.md` | 変更 | 図の worker の `startBullMQWorker` を `createJobConsumer` に、メトリクスの表の「`startJobCountsRecorder` が 30 秒ごとに」を「`createJobCountsRecorder` で作った記録が 30 秒ごとに」に直す。失敗したジョブの span を ERROR にする説明（実装の中の挙動）は `startBullMQWorker` のまま |

<details><summary>コード例</summary>

```ts
import { startBullMQWorker } from "./bullmq/queue"
import type { JobConsumer, StartWorkerOptions } from "./types/job-consumer"
import type { QueueConnection } from "./types/queue-connection"

export type JobConsumerConfig<T> = StartWorkerOptions<T> & QueueConnection

export const createJobConsumer = <T>(config: JobConsumerConfig<T>): JobConsumer => {
  switch (config.type) {
  case "bullmq":
    return startBullMQWorker(config.redis, {
      concurrency: config.concurrency,
      processor: config.processor,
      queueName: config.queueName,
    })
  }
}
```

```ts
export { createJobConsumer } from "./create-job-consumer"
export type { JobConsumerConfig } from "./create-job-consumer"
export { createJobCountsRecorder } from "./create-job-counts-recorder"
export type { JobCountsRecorderConfig } from "./create-job-counts-recorder"
export { createJobQueue } from "./create-job-queue"
export type { JobQueueConfig } from "./create-job-queue"
export * from "./jobs"
export type { JobConsumer, JobMessage, JobProcessor } from "./types/job-consumer"
export type { JobCountsRecorder } from "./types/job-counts-recorder"
export type { EnqueueOptions, JobQueue } from "./types/job-queue"
export type { QueueConnection } from "./types/queue-connection"
```

</details>

## 動作確認

- テスト
  - `pnpm --filter @repo/queue test`: 既存のテスト（`bullmq-queue.test.ts`・`bullmq-telemetry.test.ts`・`is-terminal-job-failure.test.ts`）が、実装を `src/bullmq/` から import したまま通る。factory は switch だけなのでテストを足さない
  - `pnpm --filter worker test`・`pnpm --filter api test`: 通る
  - `pnpm lint`・`pnpm build`: 通る。`grep -rn "BullMQJobQueue\|startBullMQWorker\|startJobCountsRecorder" apps/` が 0 件
- 手で確かめること
  - docker compose の Redis・Postgres・ClickHouse を起動し、`pnpm --filter worker dev` で起動のログ `worker started` が出る
  - `pnpm --filter api dev` を起動し、ログインして `POST /api/events` で `memo_viewed` を送ると（メモを作っても同じく `memo_created` が送られる）、worker が取り出して ClickHouse の `events` テーブルに行が入る。process-memo の queue には積む側が無いので、`processMemo` は手では流せない
  - `OTEL_EXPORTER_OTLP_ENDPOINT` を設定して worker を起動すると、30 秒後に `bullmq.queue.jobs` のメトリクスが Collector に届く（Collector の debug の出力か、送り先の画面で見る）
  - worker を Ctrl+C で止めると、`worker shutdown completed` が出て exit 0 で終わる
