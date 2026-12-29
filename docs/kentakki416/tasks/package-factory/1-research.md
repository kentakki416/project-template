# 調査 — packages の factory の形を data-warehouse に揃える

- チケット: https://github.com/kentakki416/project-template/issues/162
- 確かめたリビジョン: project-template `origin/main`（`cc515e54`、2026-12-29）

## 要件

1. events は、package の factory（`createEventTracker`）が config の `type`（`queue`・`none`）で実装を選ぶ。api は env の値を渡して呼ぶだけにする
2. queue は、積む側の factory（`createJobQueue`）と処理する側の factory（名前は仮に `startJobConsumer`）を持ち、どちらも config を `type` で分ける。api・worker は実装の class・関数を直接使わない（config の `type` に実装の種類を書くのは、data-warehouse と同じくよい）
3. queue のジョブの数の記録（`startJobCountsRecorder`。BullMQ だけのもの）の扱いを決める
4. data-warehouse・storage・events・logger は実装の class を export しない。redis は `IoRedis` を export しない
5. 4 を受けて、api のテストで events の fake と logger をどう使うかを決める
6. redis・db の factory は `process.env` を読まず、`url` を必ず受け取る
7. api も worker・cron と同じく、`env.ts` で検証した値を redis・db の factory に渡す
8. factory を引数なしで呼んでいる seed・create-admin のスクリプトと、api・queue のテストも、`url` を渡す
9. config の型の名前を `XxxConfig` に揃える（`CreateRedisClientOptions`・`CreateDrizzleClientOptions` を直す）
10. 次のものは factory の形の例外とし、揃えない: otel（`startTelemetry`）、redis・db に `type` が無いこと、logger（`import { logger }` で使い、env を直接読む）、errors・eslint-config・typescript-config
11. ルートの `CLAUDE.md` の「packages/ の決まり」に factory の形と例外を書き、「ディレクトリと責務」の表の `packages/` の行も合わせて直す
12. `packages/README.md` を作り、factory の形を採っていることと、その理由・例外を書く。コードの例は書かない。決まりは `CLAUDE.md`、理由は `packages/README.md` に書き、同じ説明を 2 か所に書かない
13. 各 package の README を今の作りに合わせる
14. DB の client を作る app（api・worker・cron）は、どれも `DATABASE_REPLICA_URL` を設定すれば replica を使える（2026-12-29 の依頼）

<details><summary>元の文</summary>

ユーザーの依頼: 「issueの162を対応してほしい」

設計の後の依頼（2026-12-29）: 「replicaUrlはworkerなどでもレプリカを使用するケースはありそうなので、replicaUrlは渡せるものは渡せるようにしたいです。」

issue #162「packages の factory の形を data-warehouse に揃える（events・queue に factory を足し、実装の class の export と package での env の読み取りをやめる）」の本文:

> ## 背景
>
> 外部サービスにつなぐ package の作り方が、package ごとに違う。`@repo/data-warehouse` と `@repo/storage` は package の factory が `type` で実装を選び、app は env の値を渡すだけになっている。一方で `@repo/events` と `@repo/queue` には factory が無く、app が実装の class を直接作っている。特に理由が無いものは、data-warehouse と同じ形に揃えたい。
>
> 揃える形（`@repo/data-warehouse` の形）:
>
> - `create<interface の名前>(config)` が interface の型を返す
> - 実装が複数あるときは、config を `type` で分けた union にし、factory の中で実装を選ぶ
> - 設定の値は app が `env.ts` で検証してから渡し、package は `process.env` を読まない
> - export するのは factory、interface の型、config の型だけ（ルートの `CLAUDE.md` の「client を作るものは factory だけを export し」）
>
> ## 今の作り
>
> | package | 今の作り | 揃える形と違うところ |
> | --- | --- | --- |
> | data-warehouse | `createDataWarehouse({ type, … })`（type は `clickhouse` か `none`） | 実装の class（`ClickHouseDataWarehouse`・`NoopDataWarehouse`）も export している。package の外では使われていない |
> | storage | `createStorage({ type, … })`（type は `s3` か `local`） | 実装の class（`S3Storage`・`LocalStorage`）も export している。使っている app は無い |
> | events | factory が無い。api が `EVENT_TRACKER_TYPE` を見て、`new QueueEventTracker(…)` か `new NoopEventTracker()` を選ぶ | 実装を選ぶのが app |
> | queue | factory が無い。api は `new BullMQJobQueue(…)`、worker は `startBullMQWorker(…)` を呼ぶ | 実装を選ぶのが app（実装は今 BullMQ だけ） |
> | logger | `LoggerFactory` の static メソッドが `process.env.LOGGER_TYPE` を読んで実装を選び、作ったものを `logger` として全体で 1 つ使う | 関数ではなく class。設定を受け取らず env を直接読む。実装の class 4 つも export している |
> | redis | `createRedisClient({ url?, options?, onError? })` | `url` を渡さないと package が `process.env.REDIS_URL` を読む（それも無ければ `localhost:6380`）。`IoRedis` も export しているが、package の外では使われていない |
> | db | `createDrizzleClient({ url?, replicaUrl?, onError? })` | `url`・`replicaUrl` を渡さないと package が `DATABASE_URL`・`DATABASE_REPLICA_URL`・`DB_NAME` を `process.env` から読む |
>
> ほかに揃っていないところ:
>
> - worker と cron は `createDrizzleClient` に `url: env.DATABASE_URL` を渡しているが、api は渡さず package が env を読むのに任せている。`replicaUrl` はどの app も渡していない
> - config の型の名前が `DataWarehouseConfig`・`StorageConfig` と `CreateRedisClientOptions`・`CreateDrizzleClientOptions` の 2 通りある
>
> ## 例外（factory の形に揃えないもの）
>
> 理由があるので揃えない。下のやることの 6・7 で、`CLAUDE.md` と `packages/README.md` にも書く。
>
> - otel: `startTelemetry` は client を作るものではなく、プロセスに 1 つの SDK を起動するもの
> - redis・db に `type` が無いこと: 実装が 1 つで、ライブラリの client（ioredis・Drizzle）をそのまま返す。DB を替えるときは repository の実装を足すので、factory で選ぶものが無い
> - logger: どのファイルも `import { logger } from "@repo/logger"` で使い、最初に使った時点で作られる。app の `src/index.ts` で作って配れず、app の起動の処理より前に使われうるので env を直接読む
> - errors・eslint-config・typescript-config: 作るものが無い
>
> ## やること
>
> 1. events に `createEventTracker` を足す。`type` が `queue`（queue を渡す）か `none` かで実装を選び、api はこれを呼ぶだけにする
> 2. queue に、積む側の factory（`createJobQueue`）と処理する側の factory（`startJobConsumer`。名前は仮）を足し、どちらも config を `type` で分ける。README の「組み立ては各 app に任せる」の理由（積む側と処理する側で作るものが違う、要る client が違う）は、factory を 2 つにすれば満たせるので書き直す。queue のジョブの数の記録（`startJobCountsRecorder`）は BullMQ だけのものなので、扱いを決める
> 3. 実装の class の export を外す（data-warehouse・storage・events・logger と、redis の `IoRedis`）。api のテストが events の実装の class と `LoggerFactory` を直接使っているので、テストでの使い方も決める
> 4. redis・db が `process.env` を読むのをやめ、`url` を必ず渡す形にする。api も worker・cron と同じく `env.ts` の値を渡す。引数なしで呼んでいる seed・create-admin のスクリプトと、api・queue のテストも直す
> 5. config の型の名前を `XxxConfig` に揃える
> 6. プロジェクトで統一する決まりとして、ルートの `CLAUDE.md` の「packages/ の決まり」に factory の形（上の「揃える形」）と例外を書く。「ディレクトリと責務」の表の `packages/` の行（「client を作るものは factory だけを export し…」）も合わせて直す
> 7. `packages/README.md` を作り、packages の決まりとして factory の形を採っていることと、その理由・例外を書く。コードの例は書かない。同じ説明を 2 か所に書かないよう、`CLAUDE.md` には決まりを、`packages/README.md` には理由を書く
>
> ## 完了条件
>
> - events・queue の実装を、app ではなく package の factory が選んでいる
> - data-warehouse・storage・events・queue・logger・redis が、実装の class を export していない
> - redis・db の factory が `process.env` を読まない
> - ルートの `CLAUDE.md` に factory の形と例外が書いてある
> - `packages/README.md` に、factory の形を採っていることと、その理由・例外が書いてある（コードの例は無い）
> - 各 package の README が、今の作りと合っている

</details>

## 今の実装

### 範囲

- package: data-warehouse・storage・events・queue・logger・redis・db（otel・errors・eslint-config・typescript-config は例外として触らない。ただし db の型の名前を変えると eslint-config の許可リストに波及する）
- app: api（`src/index.ts`・`src/env.ts`・テストの setup と events・logger を使うテスト）、worker（`src/index.ts`・`src/workers/`・`src/runtime/graceful-shutdown.ts`・`src/env.ts`）、cron（`src/run-task.ts`・`src/env.ts`）
- package の CLI: db の migrate・drizzle.config・seed・create-admin、data-warehouse の clickhouse/migrate
- 文書: ルートの `CLAUDE.md`・`README.md`、各 package の README、`apps/worker/CLAUDE.md`、`docs/tech-stack/bullmq.md`・`drizzle.md`、`scripts/deploy/seed-secrets.sh` のコメント
- web・admin・mobile は `@repo/*` のうち api-schema しか使わないので関係しない

### 挙動 — package ごとの作り

| package | factory | 実装を選ぶところ | export しているもの | package の外で使われているもの | 出典 |
|---|---|---|---|---|---|
| data-warehouse | `createDataWarehouse(config: DataWarehouseConfig)` | factory が `type`（`clickhouse`・`none`）で選ぶ | factory・config の型・`DataWarehouse`・`ClickHouseDataWarehouse`・`ClickHouseConfig`・`NoopDataWarehouse` | worker が factory と `DataWarehouse` の型だけ。実装の class は使われていない（`apps/worker/CLAUDE.md` が `NoopDataWarehouse` の名前を書いているだけ） | C1, C2 |
| storage | `createStorage(config: StorageConfig)` | factory が `type`（`s3`・`local`）で選ぶ | factory・config の型・`Storage`・`S3Storage`・`LocalStorage` | どこからも使われていない。ルートの README は「どの app からも使われていない」、storage の README は「全 app で利用する」と書いていて食い違う | C3, C4 |
| events | 無い | api の `src/index.ts` が `EVENT_TRACKER_TYPE` を見て `new QueueEventTracker(new BullMQJobQueue(redis, TRACK_EVENT_QUEUE_NAME))` か `new NoopEventTracker()` を作る | `EventTracker`・`TrackEventInput`・`EventSource`・`QueueEventTracker`・`NoopEventTracker`・`FakeEventTracker` | api の src が `QueueEventTracker`・`NoopEventTracker`、api のテスト 8 ファイルが `FakeEventTracker` | C5, C6 |
| queue | 無い | api が `new BullMQJobQueue(redis, queueName)`。worker は queue ごとの関数（`startProcessMemoWorker` など）の中で `startBullMQWorker(redis, { concurrency, processor, queueName })` を呼ぶ。worker は OTel の SDK を起動しているときだけ `startJobCountsRecorder(redis, { intervalMs, queueNames })` を呼ぶ | interface と型（`JobQueue`・`JobConsumer`・`JobProcessor`・`JobMessage`・`EnqueueOptions`・`StartWorkerOptions`）、BullMQ の実装（`BullMQJobQueue`・`startBullMQWorker`・`startJobCountsRecorder`・`JobCountsRecorder`）、ジョブの定義（queue 名・payload の型・jobId の作り方） | 上の 3 つの実装を api・worker が直接使う。`JobCountsRecorder` は worker の graceful shutdown の型に使う | C7, C8, C9, C10 |
| logger | `LoggerFactory.getLogger()`（static） | `getLogger` が初回に `process.env.LOGGER_TYPE`（既定 `pino`）で選び、同じものを返し続ける。知らない値は winston。pino・winston は `process.env.NODE_ENV` も読む | `logger`（Proxy）・`LoggerFactory`・実装の class 4 つ・`LOG_LEVEL`・`LOGGER_TYPE`・`NODE_ENV`・`LoggerType`・`ILogger`・`LogMetadata`・`logContext`・`LogContext` | src からは `logger`・`logContext` だけ。api のテスト 2 ファイルが `LoggerFactory` | C11, C12 |
| redis | `createRedisClient(params: CreateRedisClientOptions = {})` | 実装は 1 つ（ioredis をそのまま返す） | factory・`CreateRedisClientOptions`・`Redis`・`RedisOptions`・`IoRedis` | `IoRedis` は使われていない | C13, C14 |
| db | `createDrizzleClient(options: CreateDrizzleClientOptions = {})` | 実装は 1 つ（Drizzle の client をそのまま返す） | factory・`CreateDrizzleClientOptions`・`DrizzleClient`・`DrizzleTransaction`・テーブル定義・クエリ演算子 | — | C15 |

- events は `@repo/queue` に依存している（`QueueEventTracker` が `JobQueue<TrackEventJobData>` を受け取る）（C6）
- queue の README は「組み立ては各 app に任せる。producer と worker で作り方が違い、実装ごとに要る client も違うので、1 つの factory にはまとめない」と書いている（C10）

<details><summary>コード・ドキュメント（15 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C1 | `packages/data-warehouse/src/create-data-warehouse.ts:9` | `DataWarehouseConfig` を `type` の union にし、`createDataWarehouse` が switch で実装を選ぶ |
| C2 | `packages/data-warehouse/src/index.ts:1` | 実装の class 2 つも export している |
| C3 | `packages/storage/src/index.ts:1`、`packages/storage/src/create-storage.ts:5` | `StorageConfig` の union と `createStorage`。実装の class 2 つも export している |
| C4 | `packages/storage/README.md:3`、`README.md:228` | storage の README は「全 app で利用する」、ルートの README は「どの app からも使われていない」 |
| C5 | `packages/events/src/index.ts:1` | 実装の class 3 つ（Queue・Noop・Fake）を export している |
| C6 | `apps/api/src/index.ts:117`、`packages/events/src/queue-tracker.ts:19` | api が `EVENT_TRACKER_TYPE` で tracker を作り分ける。`QueueEventTracker` は `JobQueue` を受け取る |
| C7 | `packages/queue/src/index.ts:1`、`packages/queue/src/bullmq/index.ts:1` | interface・BullMQ の実装・ジョブの定義をまとめて export している |
| C8 | `apps/worker/src/workers/process-memo-worker.ts:16`、`apps/worker/src/workers/track-event-worker.ts:16` | queue ごとに `startBullMQWorker` を呼び、`JobConsumer` を返す |
| C9 | `apps/worker/src/index.ts:68`、`apps/worker/src/runtime/graceful-shutdown.ts:8` | `isTelemetryStarted()` のときだけ `startJobCountsRecorder` を呼ぶ。shutdown で `close()` する |
| C10 | `packages/queue/README.md:13` | 設計思想の「組み立ては各 app に任せる」 |
| C11 | `packages/logger/src/logger-factory.ts:14` | `getLogger` が `LOGGER_TYPE` を読んで 1 つだけ作る。58 行目の `logger` は、メソッドを読むたびに `getLogger()` の実体を返す Proxy |
| C12 | `packages/logger/src/index.ts:1` | 実装の class 4 つと `LoggerFactory` を export している |
| C13 | `packages/redis/src/client.ts:21` | `url` が無ければ `REDIS_URL`、それも無ければ `redis://localhost:6380` |
| C14 | `packages/redis/src/index.ts:5` | ioredis の default export を `IoRedis` として export している |
| C15 | `packages/db/src/index.ts:1` | factory・options の型・client の型・テーブル定義・演算子を export している |

</details>

### 挙動 — package が env を読むところ

| 条件 | 起きること | 出典 |
|---|---|---|
| `createRedisClient` に `url` を渡さない | `REDIS_URL` に繋ぐ。無ければ `redis://localhost:6380` | C13 |
| `createDrizzleClient` に `url` を渡さない | `DATABASE_URL`（無ければ `postgresql://…@localhost:5433/project-template_dev`）の DB 名を、`DB_NAME` があればそれに置き換えて繋ぐ | C16, C17 |
| `createDrizzleClient` に `replicaUrl` を渡さない | `DATABASE_REPLICA_URL` があれば read を replica に振る。無ければ primary だけ | C16 |
| logger のメソッドを初めて呼ぶ | `LOGGER_TYPE` で実装を選ぶ。app の `env.ts` も `LOGGER_TYPE` を検証しているが、logger には渡していない | C11, C21 |
| db の CLI（drizzle.config・migrate）を動かす | `buildConnectionString`（`DATABASE_URL` と `DB_NAME`）で繋ぐ。factory と同じ関数を使っている | C18 |
| data-warehouse の CLI（clickhouse/migrate）を動かす | CLI の `env.ts` が Zod で env を検証し、ローカルの既定値を補う。揃える先の data-warehouse も、CLI では env を読んでいる | C19 |
| `DATABASE_REPLICA_URL` を設定している環境 | 無い（Terraform・deploy の workflow・`.env.local` のどれにも無い） | C20 |

<details><summary>コード・ドキュメント（5 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C16 | `packages/db/src/drizzle/client.ts:59` | `options.url ?? buildConnectionString()`、`options.replicaUrl ?? process.env.DATABASE_REPLICA_URL` |
| C17 | `packages/db/src/connection-string.ts:7` | `DATABASE_URL`（無ければローカルの既定値）の DB 名を `DB_NAME` で置き換える |
| C18 | `packages/db/drizzle/drizzle.config.ts:10`、`packages/db/migrate/migrate.ts:55` | CLI も `buildConnectionString` で接続先を決める |
| C19 | `packages/data-warehouse/clickhouse/migrate/env.ts:22` | CLI の env を Zod で検証する。既定値はローカルの docker compose の値 |
| C20 | `infra/terraform/aws/env/{dev,min,prd}/main.tf`、`.github/workflows/deploy-aws-min.yml:385` | app に渡す secret の一覧に `DATABASE_REPLICA_URL` が無い |

</details>

### 挙動 — app ごとの組み立て

| app | DB | Redis | 実装を選ぶところ | 出典 |
|---|---|---|---|---|
| api | `createDrizzleClient({ onError })`。`url`・`replicaUrl` を渡さない | `createRedisClient({ onError })`。`url` を渡さない。この Redis を refresh token と queue の両方に使う（`maxRetriesPerRequest` は既定のまま） | `EVENT_TRACKER_TYPE`（`queue`・`none`、既定 `queue`）を app が見て tracker を作り分ける | C21, C22 |
| worker | `url: env.DATABASE_URL` | `url: env.REDIS_URL`、`maxRetriesPerRequest: null`。この Redis を全 queue の worker とジョブの数の記録に使う | `DATA_WAREHOUSE_TYPE` を app が三項演算子で見て `createDataWarehouse` に別の config を渡す（`type` を app が書き分けている） | C23 |
| cron | `url: env.DATABASE_URL` | 使わない | — | C24 |
| db の seed・create-admin | `createDrizzleClient()`（引数なし） | — | — | C25 |

- api の `env.ts` は `DATABASE_URL`・`DATABASE_REPLICA_URL`・`DB_NAME`・`REDIS_URL` を任意で検証しているが、どれも factory に渡していない。`DATABASE_URL` には「未指定なら packages/db がローカル開発用の接続文字列を使う」とコメントがある（C21）
- worker・cron の `env.ts` は、`DATABASE_URL`（worker は `REDIS_URL` も）を `NODE_ENV` が `test` 以外のときだけ必須にしている。`test` のときは `undefined` を factory に渡し、package の既定値か env に繋ぐ（C26）
- ローカルの `.env.local` では、api・worker の `DATABASE_URL` は `localhost:5433/project-template_dev`、`REDIS_URL` は `redis://localhost:6380`、api の `DB_NAME` は `project-template_dev`。今は api の開発用サーバーで `DB_NAME` が効いても繋ぎ先は変わらない（`dotenvx get` で確認）

<details><summary>コード・ドキュメント（6 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C21 | `apps/api/src/env.ts:7` | `DATABASE_URL`・`DATABASE_REPLICA_URL`・`DB_NAME`・`REDIS_URL` を任意で検証する |
| C22 | `apps/api/src/index.ts:55` | `createDrizzleClient`・`createRedisClient` を `onError` だけで呼ぶ |
| C23 | `apps/worker/src/index.ts:21` | DB・Redis に `url` を渡し、`DATA_WAREHOUSE_TYPE` で `createDataWarehouse` の config を書き分ける |
| C24 | `apps/cron/src/run-task.ts:26` | `url: env.DATABASE_URL` を渡す |
| C25 | `packages/db/drizzle/seed.ts:5`、`packages/db/drizzle/create-admin.ts:21` | `createDrizzleClient()` を引数なしで呼ぶ |
| C26 | `apps/worker/src/env.ts:39`、`apps/cron/src/env.ts:24` | `NODE_ENV !== "test"` のときだけ URL を必須にする |

</details>

### 挙動 — テストが env・実装の class に頼っているところ

| 条件 | 起きること | 出典 |
|---|---|---|
| api のテストの setup が DB・Redis に繋ぐ | `createDrizzleClient()`・`createRedisClient()` を引数なしで呼ぶ。`test/vitest.setup.ts` が `DB_NAME=project-template_test` と、`REDIS_URL` の DB 番号を 1 に書き換えた env を、package が読んでテスト用の DB・Redis に繋ぐ | C27, C28 |
| api の setup の守りのテスト | `DB_NAME` を stub して setup を読み直し、名前が `_test` で終わらない DB に繋いだら TRUNCATE を拒むかを確かめる。`DATABASE_URL` が無くても package の既定の URL で繋がる前提で、URL を組み立てずに `DB_NAME` だけを差し替えている | C29 |
| api の `pnpm test`・CI の `test:ci` | `pnpm test` は `DB_NAME=project-template_test` を付けて db の migrate（CLI）を流してから vitest。CI は `DATABASE_URL`（`_test` の DB）・`REDIS_URL`（DB 1）を env で渡す | C30, C31 |
| api の service・controller のテスト | 8 ファイルが `new FakeEventTracker()` を DI し、`inputs` で送出を確かめる | C32 |
| api の middleware のテスト（flush-events・unhandled-exception-handler） | `vi.spyOn(LoggerFactory.getLogger(), "warn" / "error")` で logger の呼び出しを確かめる | C33 |
| `vi.spyOn(logger, "warn")` を呼ぶ | 落ちる。`logger` は空の object を包む Proxy なので、spy を付けられない | テストで確認: worker の vitest で `vi.spyOn(logger, "warn")` を呼ぶと `The property "warn" is not defined on the object.` で落ち、`vi.spyOn(LoggerFactory.getLogger(), "error")` は呼び出しを拾えた |
| queue のテスト | helper は `createRedisClient` に `url: process.env.REDIS_URL ?? "redis://localhost:6380"` を渡している（url は今も渡している）。`BullMQJobQueue`・`startBullMQWorker`・`startJobCountsRecorder` は package の index ではなく `src/bullmq/` から直接 import している | C34, C35 |
| events のテスト | 実装の class を `src/` から直接 import して確かめている | C36 |

<details><summary>コード・ドキュメント（10 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C27 | `apps/api/test/controller/setup.ts:4` | `createDrizzleClient()`・`createRedisClient()` を引数なしで呼び、`testDb`・`testRedis` として export する |
| C28 | `apps/api/test/vitest.setup.ts:26` | `DB_NAME` を `project-template_test` に、`REDIS_URL` の DB 番号を 1 に書き換える |
| C29 | `apps/api/test/controller/setup.test.ts:28` | `DB_NAME` を stub して setup を読み直す |
| C30 | `apps/api/package.json:17` | `test` は `DB_NAME=project-template_test` を付けて migrate と vitest を流す。`test:ci` は付けない |
| C31 | `.github/workflows/test.yml:92` | CI のテストに `DATABASE_URL`・`REDIS_URL` を渡す |
| C32 | `apps/api/test/service/memo-service/*.test.ts`、`apps/api/test/controller/{memo,event}/*.test.ts` | `FakeEventTracker` を `@repo/events` から import する |
| C33 | `apps/api/test/middleware/flush-events.test.ts:87`、`apps/api/test/middleware/unhandled-exception-handler.test.ts:58` | `LoggerFactory.getLogger()` の実体に spy を付ける |
| C34 | `packages/queue/test/helper.ts:7` | テスト用の Redis に url を渡して作る |
| C35 | `packages/queue/test/bullmq-queue.test.ts:5`、`packages/queue/test/bullmq-telemetry.test.ts:10` | BullMQ の実装を `src/bullmq/` から直接 import する |
| C36 | `packages/events/test/queue-tracker.test.ts:3` | `QueueEventTracker` を `src/` から直接 import する |

</details>

### 挙動 — lint と文書

- db の型の名前（`CreateDrizzleClientOptions`）は、eslint-config の `db-boundary.js` の許可リストに書いてある。名前を変えると、ここも直さないと app の `src/index.ts` などで lint が落ちる（C37）
- 実装の名前・env の読み方を書いている文書（C38）
  - `apps/worker/CLAUDE.md`: `NoopDataWarehouse`・`startBullMQWorker`・「enqueue 側は `BullMQJobQueue` を作って」
  - `docs/tech-stack/bullmq.md`: `startBullMQWorker`・`QueueEventTracker`・`startJobCountsRecorder`
  - `docs/tech-stack/drizzle.md`: 「`replicaUrl`（または `DATABASE_REPLICA_URL`）を指定すると」
  - `scripts/deploy/seed-secrets.sh` のコメント: 「packages/redis の createRedisClient が process.env.REDIS_URL を見る」
  - package の README: queue（「組み立ては各 app に任せる」・`new BullMQJobQueue` の例）、events（実装の class の説明）、storage（`LocalStorage`・`S3Storage`、「全 app で利用する」）、logger（`LoggerFactory`・`LoggerFactory.reset()`）、redis（`createRedisClient()` を引数なしで呼ぶ例）、db（`url` を渡さない例）
- `packages/README.md` は無い

<details><summary>コード・ドキュメント（2 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C37 | `packages/eslint-config/db-boundary.js:24` | `@repo/db` から import してよい名前の許可リスト（`createDrizzleClient`・`CreateDrizzleClientOptions`・`DrizzleClient`） |
| C38 | `apps/worker/CLAUDE.md:67`、`docs/tech-stack/bullmq.md:25`、`docs/tech-stack/drizzle.md:159`、`scripts/deploy/seed-secrets.sh:154` | 実装の名前・env の読み方を書いている |

</details>

### 進行中の PR

- PR #164（`feat/otel-events-metered`、open）が `apps/api/src/index.ts` と、`FakeEventTracker` を使う api のテスト（Google ログインの controller・service のテスト）を変えている。この issue で直すファイルと重なる（C39）

<details><summary>コード・ドキュメント（1 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C39 | https://github.com/kentakki416/project-template/pull/164 | Google ログインの成功で `user_logged_in` を送出する。`apps/api/src/index.ts` で tracker を Google ログインの controller に渡す |

</details>

### 未確認のこと

- logger が app の `env.ts`・起動の処理より前に呼ばれる箇所があるか（issue の例外の理由）。今の作りでは、どのファイルからでも import 直後に呼べるので、呼ばれうることまでは言えるが、実際に起動前に呼んでいる箇所は全件を辿っていない

## 質問

### R1. PR #164 を merge してから、この issue の PR を main から切るか

#164 は `apps/api/src/index.ts`（tracker を Google ログインの controller に渡す）と、`FakeEventTracker` を使う api のテストを変えている。この issue でも同じファイルの tracker の作り方と `FakeEventTracker` の import を直すので、並べて進めると conflict する。

- a. #164 の merge を待ってから、main から切る
- b. #164 と並べて進め、後から merge する方が conflict を直す

**回答**: a（2026-12-29）

### R2. package の CLI（db の migrate・drizzle.config・seed・create-admin、data-warehouse の clickhouse/migrate）は、これまでどおり env を読んでよいか

要件 6 は「factory が `process.env` を読まない」。CLI は app と同じく入口で、揃える先の data-warehouse も CLI では Zod の `env.ts` で env を読んでいる（C19）。db の CLI は、factory と同じ `buildConnectionString` で env を読んでいる（C18）。seed・create-admin は issue のやることの 4 で「url を渡す」とあるので、CLI の入口で env から URL を作って factory に渡す形になる。

- a. CLI（入口）は env を読んでよい。読まないのは、app が import する factory（`src/`）だけ
- b. CLI も、決まった 1 か所（data-warehouse の `env.ts` のように Zod で検証するファイル）でだけ env を読み、そこから factory に渡す
- c. CLI も含めて、package の中では env を一切読まない

**回答**: こだわりは無い。実装が綺麗で統一できる方で（2026-12-29）。→ b で進める。data-warehouse の CLI がすでに Zod の `env.ts` 1 か所で env を読んでいて、db の CLI をそれに揃えると、app と CLI のどの入口も「Zod で検証する `env.ts` 1 か所でだけ env を読む」形になるため
