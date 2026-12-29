# PR 3 — otel: `@repo/otel` を作り、api・worker・cron で起動・終了する

## 何をするか

`packages/otel`（`@repo/otel`）を作り、api・worker・cron で OTel の SDK を起動・終了する。トレース、warn・error のログ、HTTP とランタイムのメトリクスを OTLP で `localhost:4318` に送る。ローカルに ClickStack を足して、送ったものを見られるようにする。PR 1（Node 26）が前提。PR 4・5・6 は、この PR の `@repo/otel` と env を前提にする。

## 対象

- [2-design.md](../2-design.md) の「起動するかどうか」「`@repo/otel`」「各 app での読み込み」「送るもの」「まとめて送る設定」「アプリ → Collector の送り方」「ローカル（ClickStack）」「設定（env）」
- api・worker・cron の全体（API のパス・入出力は変えない）

## 処理の流れ

1. `packages/otel` を作る。`package.json`・`tsconfig.json`・`eslint.config.js`・`vitest.config.ts` は `packages/events` に合わせる
2. 依存を入れる（版はその時の最新。`@opentelemetry/*` は同じ時期の版でそろえる）: `@opentelemetry/api`・`sdk-node`・`sdk-logs`・`exporter-trace-otlp-proto`・`exporter-metrics-otlp-proto`・`exporter-logs-otlp-proto`・`instrumentation-http`・`instrumentation-undici`・`instrumentation-express`・`instrumentation-pg`・`instrumentation-ioredis`・`instrumentation-pino`・`instrumentation-winston`・`winston-transport`（`@opentelemetry/winston-transport`）・`instrumentation-runtime-node`・`resource-detector-aws`
3. `src/start.ts` に `startTelemetry`・`isTelemetryStarted`・`shutdownTelemetry` を書く
   1. `startTelemetry` は、`endpoint` が無いか `sdkDisabled` が true なら何もせずに返る。2 回目以降も何もしない
   2. 条件を満たすときだけ、`src/node-sdk.ts`（SDK・exporter・計装を import するファイル）を `require` で読み、`NodeSDK` を作って `start()` する。`startTelemetry` は同期で終える（`--require` で読まれ、本体より先に計装を効かせるため。`import()` は非同期なので使わない）
   3. `shutdownTelemetry` は、起動していなければすぐ返る。起動していれば `sdk.shutdown()` と 5 秒のタイマーの早い方を待ち、失敗・時間切れは `diag.warn` に出して resolve する
4. `src/node-sdk.ts` で `NodeSDK` を組み立てる
   1. resource: `service.name` を引数から。`resourceDetectors` に ECS の detector を足すときは、既定の detector（`OTEL_RESOURCE_ATTRIBUTES` を読む env の detector など）が外れないかを確かめ、外れるなら一緒に渡す
   2. トレース・メトリクスの exporter は OTLP の proto。メトリクスは `PeriodicExportingMetricReader`（間隔は SDK の既定）
   3. ログは `logRecordProcessors` に、自作の `SeverityFilterLogRecordProcessor`（`BatchLogRecordProcessor` を包む）を 1 つだけ渡す
   4. 計装は 2-design.md の表のとおり個別に入れる。`pg` の `enhancedDatabaseReporting` は有効にしない
5. `src/severity-filter-log-record-processor.ts` を書く。`onEmit` で `severityNumber` が、`exportLogLevel` から変換した値以上のときだけ中の processor に渡す。`severityNumber` が無いログは捨てる。`forceFlush`・`shutdown` は中の processor に渡す
6. `src/index.ts` で `startTelemetry`・`isTelemetryStarted`・`shutdownTelemetry` と、その引数の型を export する
7. api・worker・cron の `src/env.ts` に `OTEL_EXPORTER_OTLP_ENDPOINT`（URL、任意）・`OTEL_SDK_DISABLED`（`"true"`・`"false"`、既定 `"false"`。`FLUSH_EVENTS_BEFORE_RESPONSE` と同じ書き方）・`TELEMETRY_LOG_LEVEL`（`debug`・`info`・`warn`・`error`、既定 `warn`）を足す
8. api・worker・cron に `src/instrumentation.ts` を足す。`env` を読み、`startTelemetry({ endpoint, sdkDisabled, serviceName, exportLogLevel })` を呼ぶだけ
9. 読み込み方を足す
   1. Dockerfile の runner に `ENV NODE_OPTIONS="--require /app/dist/instrumentation.js"`（runner の `WORKDIR` が `/app` で、`dist` がその下にあることを確かめる。cwd に依らないよう絶対パスにする）
   2. `package.json` の `dev` と cron の task のスクリプト（`cleanup:old-memos`）を `tsx watch --import ./src/instrumentation.ts src/index.ts` の形にする（cron の task は `tsx --import ./src/instrumentation.ts src/task/cleanup-old-memos.ts`）
10. 終わり方に `await shutdownTelemetry()` を足す
    1. api: `shutdown` の、DB・Redis を閉じた後で `process.exit(0)` の前。`uncaughtException`・`unhandledRejection` の、`logger.error` の後で `process.exit(1)` の前（handler を async にする）
    2. worker: `setupGracefulShutdown` の、接続を閉じた後で `process.exit(0)` の前と、catch の `process.exit(1)` の前
    3. cron: `runTask` の `.finally(disconnect)` を「`disconnect` の後に `shutdownTelemetry`」にする（`.catch` の `process.exit(1)` より前に送り切る）。`exitOnSignal` の `disconnect` の後
11. ローカル
    1. `docker-compose.yaml` に `clickstack` のサービスを足す（`docker.clickhouse.com/clickhouse/clickstack-local` の 2.x のタグを固定。ポートは `${CLICKSTACK_UI_PORT:-8090}:8080`・`${OTEL_HTTP_PORT:-4318}:4318`・`${OTEL_GRPC_PORT:-4317}:4317`）
    2. ルートで `npx dotenvx set` を使い、api・worker・cron の `.env.local` に `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`・`OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=local`・`OTEL_LOG_LEVEL=warn` を足す
12. ドキュメント
    1. `packages/otel/README.md`: 何の package か、起動の条件、SDK が直接読む `OTEL_*` の一覧と既定値、送り先を変えるときにアプリを変えない理由、Node の app を足すときに要るもの（2-design.md の「サービスが増えたときに変えるところ」の新しい Node の app の行）
    2. `docs/tech-stack/opentelemetry.md`（`docs/tech-stack/README.md` の一覧にも足す）: 採用理由、行動イベント（`@repo/events`）との違い、2 段の送り方
    3. ルートの CLAUDE.md: 「ディレクトリと責務」の `packages/` の行に `otel`、アーキテクチャ戦略に観測（OTel）の短い節。ルートの README のローカルの環境構築に ClickStack の UI の URL（`http://localhost:8090`）
13. `pnpm lint:fix`、coding-style skill で見直す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/otel/package.json`・`tsconfig.json`・`eslint.config.js`・`vitest.config.ts` | 新規 | `packages/events` に合わせる |
| `packages/otel/src/start.ts` | 新規 | `startTelemetry`・`isTelemetryStarted`・`shutdownTelemetry`。SDK の読み込みは条件を満たしたときだけ |
| `packages/otel/src/node-sdk.ts` | 新規 | `NodeSDK` の組み立て |
| `packages/otel/src/severity-filter-log-record-processor.ts` | 新規 | warn より下のログを捨てる |
| `packages/otel/src/index.ts` | 新規 | export（ファイル名順） |
| `packages/otel/test/*.test.ts` | 新規 | 下の「動作確認」 |
| `packages/otel/README.md` | 新規 | — |
| `apps/{api,worker,cron}/src/env.ts` | 変更 | 3 つの env |
| `apps/{api,worker,cron}/src/instrumentation.ts` | 新規 | `startTelemetry` を呼ぶだけ |
| `apps/{api,worker,cron}/package.json` | 変更 | `@repo/otel` の依存、`dev`・task のスクリプト |
| `apps/{api,worker,cron}/Dockerfile` | 変更 | runner の `NODE_OPTIONS` |
| `apps/api/src/index.ts` | 変更 | `shutdown`・`uncaughtException`・`unhandledRejection` |
| `apps/worker/src/runtime/graceful-shutdown.ts` | 変更 | exit の前 |
| `apps/cron/src/run-task.ts` | 変更 | 終了と `exitOnSignal` |
| `apps/{api,worker,cron}/.env.local` | 変更 | dotenvx で 3 つ |
| `docker-compose.yaml` | 変更 | `clickstack` |
| `docs/tech-stack/opentelemetry.md`・`docs/tech-stack/README.md` | 新規・変更 | — |
| `CLAUDE.md`・`README.md`（ルート） | 変更 | — |

<details><summary>コード例</summary>

```ts
export const startTelemetry = (options: StartTelemetryOptions): void => {
  if (sdk !== undefined) return
  if (!options.endpoint || options.sdkDisabled) return
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { createNodeSdk } = require("./node-sdk") as typeof import("./node-sdk")
  sdk = createNodeSdk(options)
  sdk.start()
}
```

```ts
export class SeverityFilterLogRecordProcessor implements LogRecordProcessor {
  constructor(
    private readonly _minSeverity: SeverityNumber,
    private readonly _inner: LogRecordProcessor,
  ) {}

  onEmit(logRecord: SdkLogRecord, context?: Context): void {
    if (logRecord.severityNumber === undefined) return
    if (logRecord.severityNumber < this._minSeverity) return
    this._inner.onEmit(logRecord, context)
  }

  forceFlush(): Promise<void> {
    return this._inner.forceFlush()
  }

  shutdown(): Promise<void> {
    return this._inner.shutdown()
  }
}
```

`onEmit` の引数の型名（`SdkLogRecord`・`ReadWriteLogRecord`）は、入れた `@opentelemetry/sdk-logs` の版の型に合わせる。`eslint-disable` を書くときは、直前の行に「起動しない環境（min の Lambda）で SDK を読み込まないため」と理由を書く。

</details>

## 動作確認

テスト（`packages/otel`）

- 正常系
  - `endpoint` があり `sdkDisabled` が false のとき、`isTelemetryStarted()` が true になる。2 回呼んでも SDK は 1 つ
  - `SeverityFilterLogRecordProcessor`: しきい値 warn で、warn・error のログは中の processor に渡り、debug・info は渡らない（中の processor は `vi.fn()` で持つ fake）。境界値として、ちょうど warn（`SeverityNumber.WARN`）のログが渡ることを確かめる
  - `forceFlush`・`shutdown` が中の processor に渡る
- 異常系
  - `endpoint` が無い・空文字のとき、`sdkDisabled` が true のとき、起動しない（`isTelemetryStarted()` が false）
  - 起動していないときの `shutdownTelemetry()` が resolve する
  - `severityNumber` が無いログは渡らない
  - 上限つきで待つ部分（`sdk.shutdown()` の Promise と上限を受け取る関数に分け、`forTesting` で出す）に、reject する Promise を渡すと resolve する。終わらない Promise を渡すと、上限の 5 秒で resolve する（fake timer で確かめる）。境界値として、4999 ms ではまだ待っていることも確かめる

テストで SDK を実際に起動すると、ほかのテストのモジュールにも計装が掛かる。起動するテストは 1 ファイルにまとめ、そのファイルの中で `shutdownTelemetry` する。

手で確かめること（ローカル）

- `docker compose up` で ClickStack が起動し、`http://localhost:8090` の UI が開く
- api を `pnpm dev` で起動してメモを作り、UI に `service.name=api` のトレースが出る。HTTP・Express・Postgres の span が親子になっている
- api で warn を出す操作（存在しないメモの取得で 404 など、`sendError` が warn を出すもの）をすると、UI のログに出る。info のログは UI に出ず、ターミナル（stdout）には出る
- stdout の JSON のログに `trace_id`・`span_id` が付く
- UI のメトリクスに `http.server.request.duration` と Node のランタイムのメトリクスが出る。`http.route` が属性に入るかを見て、1-research.md の未確認のことを埋める
- `password` を含むオブジェクトを warn でログに出し、UI のログで伏せられていることを確かめる（1-research.md の未確認のこと。伏せられていなければ、実装を止めて相談する）
- api の起動時に `instrumentation.ts` が 1 回だけ実行される（確かめるときだけ `instrumentation.ts` に一時的にログを足して見る。コミットしない）
- ClickStack を止めても api は応答し続け、ターミナルに SDK の送信の失敗の warn が出る（`OTEL_LOG_LEVEL=warn`）
- `.env.local` から `OTEL_EXPORTER_OTLP_ENDPOINT` を外すと、SDK が起動しない（UI に何も来ない）。`OTEL_SDK_DISABLED=true` でも同じ
- api を Ctrl+C で止めると、5 秒以内に終わる。止める直前のリクエストのトレースが UI に届いている
- cron の `cleanup:old-memos` を実行すると、終わった後に UI に `service.name=cron` のトレースが届いている
- 負荷を測る: ローカルで api を `pnpm build` して `node` で起動し、SDK を起動したとき（`.env.local` のまま）と、`OTEL_SDK_DISABLED=true` のときに、同じ負荷（`npx autocannon` でメモの一覧の取得を 30 秒）を掛け、レイテンシの p50・p99 と CPU を比べて PR に書く。大きく増えたら、ノイズの多い計装を絞るか相談する
- `pnpm why @opentelemetry/api` で、workspace に入っている版が 1 つだけ（PR 4・5 で `@repo/queue`・`@repo/events` に足すときも、同じ版の範囲にする）
- api のイメージを `OTEL_EXPORTER_OTLP_ENDPOINT` 無しで起動すると、liveness の API が 200 を返し、ClickStack には何も届かない
- api のイメージを `OTEL_EXPORTER_OTLP_ENDPOINT=http://host.docker.internal:4318` で起動すると、ClickStack にトレースが届く（`NODE_OPTIONS` の `--require` が効いている）
