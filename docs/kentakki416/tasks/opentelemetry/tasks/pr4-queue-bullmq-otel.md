# PR 4 — queue・worker: bullmq-otel でジョブをトレースにつなぐ

## 何をするか

`@repo/queue` の Queue と Worker に bullmq-otel を渡し、api がジョブを積んだときのトレースに、worker がそのジョブを処理する span をつなぐ。ジョブの完了数・失敗数・処理時間と、キューの状態ごとのジョブ数も記録する。PR 2（BullMQ 6）と PR 3（`@repo/otel`）が前提。

## 対象

- [2-design.md の「api → worker のトレース（BullMQ）」](../2-design.md#api--worker-のトレースbullmq)
- キュー: `process-memo`・`track-event`

## 処理の流れ

1. `packages/queue` に `bullmq-otel` の 2.x と `@opentelemetry/api` を足す
2. `packages/queue/src/bullmq-queue.ts` で、`BullMQOtel` を `{ enableMetrics: true, tracerName: "@repo/queue", meterName: "@repo/queue" }` で作る関数を置き、`BullMQJobQueue` の `new Queue` と `startBullMQWorker` の `new Worker` の options に `telemetry` として渡す
   1. `BullMQOtel` はモジュールの読み込み時ではなく、`BullMQJobQueue` の constructor と `startBullMQWorker` の中で作る。SDK の起動より前に作ったメーターは、起動した後も何も記録しないため
   2. SDK が起動していなければ何もしないので、起動しているかで分けずに常に渡す
3. `packages/queue/src/bullmq-queue.ts` に、キューの状態ごとのジョブ数を一定の間隔で記録する `startJobCountsRecorder({ intervalMs, queueNames, redis })` を足す。queue ごとに `Queue` を作り、間隔ごとに `recordJobCountsMetric()` を呼ぶ。止めるための `{ close(): Promise<void> }` を返し、`close` はタイマーを止めて `Queue` を閉じる。`recordJobCountsMetric()` の失敗は warn のログを出して次の間隔に進む（worker は止めない）
4. `packages/queue/src/index.ts` から export する
5. worker の `src/index.ts` で、`isTelemetryStarted()` が true のときだけ、`process-memo`・`track-event` の 2 つで `startJobCountsRecorder({ intervalMs: 30_000, ... })` を起動する
6. `src/runtime/graceful-shutdown.ts` の `ShutdownDeps` に、止めるもの（recorder）を足し、consumer を閉じた後、Redis を切る前に `close` する
7. `docs/tech-stack/bullmq.md` に、telemetry を渡していることと、記録するメトリクスの名前を足す
8. `apps/worker/CLAUDE.md` の「新 Queue の追加」の手順に、キューの滞留を記録する一覧にキュー名を足すことを書く

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/queue/package.json` | 変更 | `bullmq-otel`・`@opentelemetry/api` |
| `packages/queue/src/bullmq-queue.ts` | 変更 | `telemetry` を渡す。`startJobCountsRecorder` |
| `packages/queue/src/index.ts` | 変更 | export |
| `packages/queue/test/bullmq-otel.test.ts` | 新規 | 下の「動作確認」 |
| `apps/worker/package.json` | 変更 | `@repo/otel` |
| `apps/worker/src/index.ts` | 変更 | recorder の起動 |
| `apps/worker/src/runtime/graceful-shutdown.ts` | 変更 | recorder を止める |
| `docs/tech-stack/bullmq.md` | 変更 | — |
| `apps/worker/CLAUDE.md` | 変更 | 「新 Queue の追加」の手順 |

<details><summary>コード例</summary>

テストで span を集める準備（`packages/queue` の devDependencies に `@opentelemetry/sdk-trace-base`・`@opentelemetry/context-async-hooks` を足す）。

```ts
const spanExporter = new InMemorySpanExporter()
const tracerProvider = new BasicTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(spanExporter)],
})
trace.setGlobalTracerProvider(tracerProvider)
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
```

`BasicTracerProvider` の constructor の引数（`spanProcessors`）と登録の仕方は、入れた版の `@opentelemetry/sdk-trace-base` に合わせる。

</details>

## 動作確認

テスト（`packages/queue`、実 Redis）

- 正常系
  - tracer provider を登録したうえで、親の span の中で `BullMQJobQueue.enqueue` し、`startBullMQWorker` で処理させると、処理の span の trace id が親の span と同じになる
  - `startJobCountsRecorder` を短い間隔で起動し、メーターに記録された `bullmq.queue.jobs` に、積んだジョブの数が入る（meter provider と in-memory の metric exporter で読む）
  - `close` の後は記録されず、Redis の接続が残らない
- 異常系
  - tracer provider を登録しないとき（SDK が起動していないとき）も、積む・処理するが今までどおり動く
  - deploy の入れ替わりの間を想定し、`telemetry` を渡した Queue で積んだジョブを `telemetry` を渡さない Worker で処理でき、逆の組み合わせでも処理できる
  - ジョブが失敗したとき、処理の span が error の状態になる

手で確かめること（ローカルの ClickStack）

- api でメモを作ると、1 本のトレースの中に api の HTTP の span、ジョブを積む span、worker の処理の span、ClickHouse への INSERT の span が並ぶ
- メトリクスに `bullmq.jobs.completed`・`bullmq.job.duration`・`bullmq.queue.jobs`（2 つのキュー）が出る
- worker を Ctrl+C で止めると、recorder が止まってから exit する
