# PR 4 — queue・worker: bullmq-otel でジョブをトレースにつなぐ

- PR: https://github.com/kentakki416/project-template/pull/161

## 何をするか

`@repo/queue` の Queue と Worker に bullmq-otel を渡し、api がジョブを積んだときのトレースに、worker がそのジョブを処理する span をつなぐ。ジョブの完了数・失敗数・処理時間と、キューの状態ごとのジョブ数も記録する。PR 2（BullMQ 6）と PR 3（`@repo/otel`）が前提。

## 対象

- [2-design.md の「api → worker のトレース（BullMQ）」](../2-design.md#api--worker-のトレースbullmq)
- キュー: `process-memo`・`track-event`

## 処理の流れ

1. `packages/queue` に `bullmq-otel` の 2.x と `@opentelemetry/api` を足す
2. BullMQ の実装を `packages/queue/src/bullmq/` に移し、`queue.ts`（Queue と Worker）・`job-counts-recorder.ts`（下の 3）・`telemetry.ts`（計装を作る関数）に分ける。`telemetry.ts` で、`BullMQOtel` を `{ enableMetrics: true, tracerName: "@repo/queue", meterName: "@repo/queue" }` で作る関数を置き、`BullMQJobQueue` の `new Queue` と `startBullMQWorker` の `new Worker` の options に `telemetry` として渡す
   1. `BullMQOtel` はモジュールの読み込み時ではなく、`BullMQJobQueue` の constructor と `startBullMQWorker` の中で作る。SDK の起動より前に作ったメーターは、起動した後も何も記録しないため
   2. SDK が起動していなければ何もしないので、起動しているかで分けずに常に渡す
   3. `startBullMQWorker` の processor の呼び出しを try/catch で包み、throw したら `trace.getActiveSpan()?.setStatus({ code: SpanStatusCode.ERROR })` してから投げ直す。BullMQ は例外を記録するだけで、状態を ERROR にしない。メッセージは状態に写さない（例外のイベントに入っている）
3. `packages/queue/src/bullmq/job-counts-recorder.ts` に、キューの状態ごとのジョブ数を一定の間隔で記録する `startJobCountsRecorder(redis, { intervalMs, queueNames })` を足す（引数の形は `startBullMQWorker(redis, options)` に合わせる）。queue ごとに `Queue` を作り、間隔ごとに `recordJobCountsMetric()` を呼ぶ。次の回は前の回が終わってから `setTimeout` で予約する（Redis が遅くても重ならない）。止めるための `{ close(): Promise<void> }` を返し、`close` は次の回の予約を止め、記録の途中ならその完了を待ってから `Queue` を閉じる。`recordJobCountsMetric()` の失敗は、`convertErrorToMessage`（`@repo/errors`）で文字列にした理由を warn のログに出して次の間隔に進む（worker は止めない）
4. `packages/queue/src/bullmq/index.ts` で名前を並べて export し（`queue.ts` の `forTesting` を出さないため）、`packages/queue/src/index.ts` から export する
5. worker の `src/const/index.ts` に、記録する queue の名前（`QUEUE_NAMES`。`process-memo`・`track-event`）と記録の間隔（`JOB_COUNTS_RECORD_INTERVAL_MS`。30 秒）を置き、`src/index.ts` で `isTelemetryStarted()` が true のときだけ `startJobCountsRecorder` を起動する
6. `src/runtime/graceful-shutdown.ts` の `ShutdownDeps` に、止めるもの（recorder）を足し、consumer を閉じた後、Redis を切る前に `close` する
7. `docs/tech-stack/bullmq.md` に、telemetry を渡していることと、記録するメトリクスの名前を足す
8. `apps/worker/CLAUDE.md` の「新 Queue の追加」の手順に、キューの滞留を記録する一覧にキュー名を足すことを書く。終了の順番にも、recorder を止める段を足す
9. `packages/otel/src/node-sdk.ts` の ioredis の計装に `dbStatementSerializer: (cmdName) => cmdName` を渡す（[2-design.md の「送り先に個人情報を出さない」](../2-design.md#送り先に個人情報を出さない)）。worker の処理の span が親になると、BullMQ の `EVALSHA` も span になり、既定ではその引数が全部入るため
10. ルートの `CLAUDE.md` の「観測」に、options で渡す計装はそのライブラリを包む package（`@repo/queue`）で渡すことを書く。`packages/queue/README.md` にも同じ考えを書く

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/queue/package.json` | 変更 | `bullmq-otel`・`@opentelemetry/api`・`@repo/errors`。devDependencies に `@opentelemetry/sdk-trace`・`@opentelemetry/sdk-metrics`・`@opentelemetry/context-async-hooks`・`@opentelemetry/core` |
| `packages/queue/src/bullmq-queue.ts` → `packages/queue/src/bullmq/queue.ts` | 移動・変更 | `telemetry` を渡す。失敗した span を ERROR にする |
| `packages/queue/src/bullmq/job-counts-recorder.ts` | 新規 | `startJobCountsRecorder` |
| `packages/queue/src/bullmq/telemetry.ts` | 新規 | `createBullMQTelemetry` |
| `packages/queue/src/bullmq/index.ts` | 新規 | export |
| `packages/queue/src/index.ts` | 変更 | `./bullmq` から export |
| `packages/queue/test/bullmq-telemetry.test.ts` | 新規 | 下の「動作確認」 |
| `packages/queue/README.md` | 変更 | 計装をこの package で渡すこと |
| `packages/otel/src/node-sdk.ts` | 変更 | ioredis の計装の `dbStatementSerializer` |
| `packages/otel/test/node-sdk.test.ts` | 新規 | ioredis の計装がコマンドの名前だけを残す |
| `apps/worker/src/const/index.ts` | 新規 | 記録する queue の名前と記録の間隔 |
| `apps/worker/src/index.ts` | 変更 | recorder の起動（`apps/worker/package.json` には `@repo/otel` が既にある） |
| `apps/worker/src/runtime/graceful-shutdown.ts` | 変更 | recorder を止める |
| `docs/tech-stack/bullmq.md` | 変更 | トレースとメトリクスの節 |
| `docs/tech-stack/opentelemetry.md` | 変更 | BullMQ のトレース・メトリクスと、Redis の引数を残さないこと |
| `apps/worker/CLAUDE.md` | 変更 | 「新 Queue の追加」の手順と終了の順番 |
| `CLAUDE.md` | 変更 | 「観測」の計装の置き場所 |

<details><summary>コード例</summary>

テストで span とメトリクスを集める準備（`@opentelemetry/sdk-trace` 3.x・`@opentelemetry/sdk-metrics` 3.x）。bullmq-otel はジョブにトレースの文脈を入れるのに global の propagator を使うので、propagator も登録する（NodeSDK は起動時に登録する）。

```ts
const spanExporter = new InMemorySpanExporter()
const tracerProvider = new TracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })],
})
const metricReader = new TestMetricReader()
const meterProvider = new MeterProvider({ readers: [metricReader] })
context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
propagation.setGlobalPropagator(new W3CTraceContextPropagator())
trace.setGlobalTracerProvider(tracerProvider)
metrics.setGlobalMeterProvider(meterProvider)
```

`TestMetricReader` は `MetricReader` を継いで `onForceFlush`・`onShutdown` を実装し、`collect()` で読む。

</details>

## 動作確認

テスト（`packages/queue`、実 Redis）

- 正常系
  - tracer provider を登録したうえで、親の span の中で `BullMQJobQueue.enqueue` し、`startBullMQWorker` で処理させると、処理の span の trace id が親の span と同じになる
  - ジョブが 1 件完了すると、`bullmq.jobs.completed` と、完了したジョブの `bullmq.job.duration` の記録の数がそれぞれ 1 増える
  - `startJobCountsRecorder` を短い間隔で起動し、メーターに記録された `bullmq.queue.jobs` に、積んだジョブの数が入る（meter provider と `MetricReader` の `collect()` で読む）
  - `close` の後は記録されず、Redis の接続が残らない。渡した接続は閉じない
  - ioredis の計装の `dbStatementSerializer` が、`EVALSHA`・`AUTH` をコマンドの名前だけにする（`packages/otel`）
- 異常系
  - tracer provider を登録しないとき（SDK が起動していないとき）も、積む・処理するが今までどおり動く
  - deploy の入れ替わりの間を想定し、`telemetry` を渡した Queue で積んだジョブを `telemetry` を渡さない Worker で処理でき、逆の組み合わせでも処理できる
  - ジョブが失敗したとき、処理の span が error の状態になり、`exception` のイベントを持つ
  - `recordJobCountsMetric()` が 1 回失敗しても、次の回に記録する

手で確かめること（ローカルの ClickStack）

- api でメモを作ると、1 本のトレースの中に api の HTTP の span、ジョブを積む span、worker の処理の span、ClickHouse への INSERT の span が並ぶ
- メトリクスに `bullmq.jobs.completed`・`bullmq.job.duration`・`bullmq.queue.jobs`（2 つのキュー）が出る
- worker を Ctrl+C で止めると、recorder が止まってから exit する
