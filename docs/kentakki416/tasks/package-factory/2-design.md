# 設計 — packages の factory の形を data-warehouse に揃える

前提: [1-research.md](1-research.md)（R1: #164 の merge を待って main から切る。R2: CLI も Zod で検証する `env.ts` 1 か所でだけ env を読む。要件 14: api・worker・cron のどれも replica を使えるようにする）

D1〜D7 の回答（どれも a。D1 は一度 b にした後、a に変えた）を反映した。D8・D9 は D1 を b にしたときの質問で、a に変えたので要らなくなった。D10・D11 は、決まりがプロジェクトで揃うかを見直して足した質問。

## 設計

### 揃える形

ルートの `CLAUDE.md` の「packages/ の決まり」に書く決まり。issue の「揃える形」を、今の package（queue のジョブの定義・db のテーブル定義など、factory でも型でもないものを export している）に当てはまるように書き直したもの。

1. factory は `create<作るもの>(config: <作るもの>Config)` の名前にし、作るものの interface の型を返す
2. 実装を差し替える前提の interface（`DataWarehouse`・`Storage`・`EventTracker`・`JobQueue` など）を返す factory は、実装が 1 つでも config を `type` で分けた union にし、factory の中で実装を選ぶ。app は `type` と、その `type` に要る値だけを渡す
3. factory は `process.env` を読まない。app は `src/env.ts`、package の CLI は CLI の `env.ts` で検証した値を渡す
4. 実装の class・関数は export しない。export するのは、factory・interface と config の型・interface が受け渡す型・その package が正本の定義（queue のジョブの定義・db のテーブル定義など）

例外（揃えないもの）:

| 例外 | 揃えないところ | 理由（`packages/README.md` に書く） |
|---|---|---|
| otel | factory ではなく `startTelemetry` | client を作るものではなく、プロセスに 1 つの SDK を起動するもの |
| redis・db | config に `type` が無い | ライブラリの client（ioredis・Drizzle）をそのまま返し、差し替える前提の interface が無い。DB を替えるときは repository の実装を足す |
| logger | factory が無く、`import { logger }` で使い、env を直接読む | どのファイルからも import して使い、app の `src/index.ts` で作って配れない。app の起動の処理より前に使われうる |
| errors・eslint-config・typescript-config | factory が無い | 作るものが無い |
| package の CLI | env を読む | app と同じく入口。読むのは CLI の `env.ts` 1 か所だけ |

`CLAUDE.md` と `packages/README.md` の分け方:

- `CLAUDE.md` の「packages/ の決まり」に 6 として、上の 1〜4 と例外の一覧（名前と揃えないところだけ）を足す。「ディレクトリと責務」の表の `packages/` の行の「client を作るものは factory だけを export し」は、「外部サービスにつなぐものは factory で作らせ（形は「packages/ の決まり」の 6）」に直す
- `packages/README.md` を新しく作り、`packages/` が何か、factory の形を採る理由（app が実装の class を知らずに済み、実装を足しても app が変わらない／`type` の union にすると、`type` ごとに要る値だけを要求できる／env の検証が入口の `env.ts` 1 か所に集まる）、採らなかった案（app が実装を選ぶ・package が env を読む）、例外ごとの理由を書く。決まりそのものとコードの例は書かない。package の一覧はルートの README にあるので書かない
- 決まり 3（factory は env を読まない）と 4（実装を export しない）は、lint を足さずにレビューで守る（D10）

### package ごとの変更

| package | factory | config の型 | export をやめるもの |
|---|---|---|---|
| queue | `createJobQueue<T>`・`createJobConsumer<T>`・`createJobCountsRecorder`（D1・D2） | `JobQueueConfig`・`JobConsumerConfig<T>`・`JobCountsRecorderConfig`。どれも、使う実装と client をまとめた `QueueConnection`（今は `type: "bullmq"` と `redis` だけ）に、実装に依らない値を足す | `BullMQJobQueue`・`startBullMQWorker`・`startJobCountsRecorder`・`StartWorkerOptions`（`JobConsumerConfig<T>` の中で使うので、型は消さずに export だけやめる） |
| events | `createEventTracker`（新規） | `EventTrackerConfig`（`{ type: "queue", queue }` か `{ type: "none" }`） | `QueueEventTracker`・`NoopEventTracker`・`FakeEventTracker`（D3） |
| data-warehouse | 変えない | 変えない | `ClickHouseDataWarehouse`・`NoopDataWarehouse`・`ClickHouseConfig` |
| storage | 変えない | 変えない | `S3Storage`・`LocalStorage` |
| logger | 無い（例外） | — | `LoggerFactory`・実装の class 4 つ・`LOG_LEVEL`・`LOGGER_TYPE`・`NODE_ENV`・`LoggerType`（どれも package の外で使われていない） |
| redis | `createRedisClient`（`url` を必須にする） | `RedisClientConfig`（`CreateRedisClientOptions` を改名） | `IoRedis` |
| db | `createDrizzleClient`（`url` を必須にする） | `DrizzleClientConfig`（`CreateDrizzleClientOptions` を改名） | — |

- config の型の名前は、factory の名前から `create` を外して `Config` を付ける（`createDataWarehouse` → `DataWarehouseConfig`、`createRedisClient` → `RedisClientConfig`）
- 実装の class・関数は、名前も中身も変えずに package の中に残し、factory から呼ぶ。package のテストは、これまでどおり実装のファイルを直接 import して確かめる
- factory は `type` で switch するだけなので、テストを足さない（data-warehouse・storage と同じ）

変えた後の組み立て（api・worker）:

```mermaid
flowchart LR
    subgraph api
        aenv["env.ts"] --> aidx["src/index.ts"]
    end
    subgraph worker
        wenv["env.ts"] --> widx["src/index.ts"]
    end
    aidx -- "url" --> redis["createRedisClient"]
    aidx -- "url・replicaUrl" --> db["createDrizzleClient"]
    aidx -- "QueueConnection・queueName" --> jq["createJobQueue"]
    aidx -- "type: queue（JobQueue）か none" --> et["createEventTracker"]
    widx -- "url" --> redis
    widx -- "url・replicaUrl" --> db
    widx -- "QueueConnection・queueName・processor" --> jc["createJobConsumer"]
    widx -- "QueueConnection・queueNames（OTel の SDK を起動しているときだけ）" --> jr["createJobCountsRecorder"]
    widx -- "type: clickhouse か none" --> dwh["createDataWarehouse"]
```

### queue

| ファイル | 中身 |
|---|---|
| `packages/queue/src/types/`（`src/types.ts` を分ける） | 実装に依らない interface と型。積む側（`job-queue.ts`）・処理する側（`job-consumer.ts`）・ジョブの数の記録（`job-counts-recorder.ts`）でファイルを分ける。`JobCountsRecorder` を `bullmq/` から移す。`StartWorkerOptions<T>` は残し、index から export しない。`types/index.ts` は置かない（`domain/core/src/types/` と同じ） |
| `packages/queue/src/types/queue-connection.ts`（新規） | `QueueConnection`。使う実装（`type`）と、その実装がつなぐ先の client（BullMQ なら `redis`） |
| `packages/queue/src/create-job-queue.ts`（新規） | `JobQueueConfig` と `createJobQueue<T>`。`type: "bullmq"` なら `BullMQJobQueue` を作る |
| `packages/queue/src/create-job-consumer.ts`（新規） | `JobConsumerConfig<T>` と `createJobConsumer<T>`。`type: "bullmq"` なら `startBullMQWorker` を呼ぶ |
| `packages/queue/src/create-job-counts-recorder.ts`（新規） | `JobCountsRecorderConfig` と `createJobCountsRecorder`。`type: "bullmq"` なら `startJobCountsRecorder` を呼ぶ |
| `packages/queue/src/bullmq/` | 実装。名前も中身も変えない。index から export しない |
| `packages/queue/src/index.ts` | `export *` をやめ、factory・config の型・`QueueConnection`・interface の型・ジョブの定義を名前で並べる（`bullmq/queue.ts` の `forTesting` を漏らさないため、`export *` を残さない） |

- config は、実装に依らない値（consumer なら `queueName`・`processor`・`concurrency`、記録なら `queueNames`・`intervalMs`）に、`QueueConnection`（BullMQ なら `{ redis, type: "bullmq" }`）を `&` で足す。実装を足すときは `QueueConnection` を union にする
- `QueueConnection` は各 app の `src/index.ts` で 1 回だけ作り、その app のすべての factory に渡す（[judge-yourself.md](judge-yourself.md) の Q1）。積む側（api）と処理する側（worker）は同じ実装でないと、積んだジョブを誰も取り出さない。factory を呼ぶところごとに `type` を書くと、api と worker で 4 か所になり、替えるときに直し漏れが起きる
- ジョブを処理する consumer と、ジョブの数を数える記録は、別の factory のままにする（D1）。今の `bullmq/` で Worker とジョブの数の記録のファイルを分けているのと同じ理由で、処理と観測は役割が違うため
- worker の `startProcessMemoWorker`・`startTrackEventWorker` は、受け取った `QueueConnection` を `createJobConsumer({ ...queueConnection, … })` に渡し、どの実装かを知らない。ジョブの数の記録は今と同じく、OTel の SDK を起動しているときだけ worker の `src/index.ts` で、`QUEUE_NAMES` の queue の分を 1 つ作る。graceful shutdown の止める順も変えない
- README の設計思想の「組み立ては各 app に任せる」を、「積む側・処理する側・ジョブの数の記録で factory を分け、`type` ごとに要る client を config で受け取る」に書き直す（issue のやることの 2）。分け方・使い方の例も直す
- `apps/worker/CLAUDE.md`（新 Queue の追加の手順・enqueue 側の説明）と `docs/tech-stack/bullmq.md`（app がどこで何を呼ぶか）を factory の名前に直す。bullmq.md のうち、実装の中の挙動を説明しているところ（span を ERROR にする関数など）は、実装の名前のままにする

### events

- `packages/events/src/create-event-tracker.ts` に `EventTrackerConfig` と `createEventTracker` を置く。`type: "queue"` なら `QueueEventTracker`、`type: "none"` なら `NoopEventTracker` を作る
- api の `src/index.ts` は、`EVENT_TRACKER_TYPE` が `queue` なら `createJobQueue` で作った queue を渡し、`none` なら `{ type: "none" }` を渡す（worker の `DATA_WAREHOUSE_TYPE` と同じ書き方）
- `FakeEventTracker` は api のテストの側に移す（D3）。events の README の「テスト用の `FakeEventTracker` を提供し」と実装の class の説明を直す

### data-warehouse・storage

- index から実装の class を外す。`apps/worker/CLAUDE.md` の `NoopDataWarehouse` の名前は「`none` の実装」に直す
- storage の README の「全 app で利用する」（今はどの app も使っていない）と、使い方の例（無い env `STORAGE_TYPE` を使っている）を、今の作りに合わせる

### logger

- logger の形は例外として残す（`import { logger }`・env を直接読む・最初に使った時点で作る）
- `logger` を Proxy から、4 つのメソッドが呼ばれたときに実体を作ってそこに渡す object に変え、`LoggerFactory` は class をやめて package の中の関数にし、export しない（D4）
- api のテスト 2 ファイルは `vi.spyOn(logger, "warn" / "error")` に直す
- README の Proxy の説明・`LoggerFactory.reset()` の記述を直す

### redis・db

- factory の config の `url` を必須にし、`process.env` と既定の URL を読まない。引数の既定値（`= {}`）も消す
- db の `src/connection-string.ts` を消す。`DATABASE_URL` の DB 名を `DB_NAME` で置き換える処理は、db の CLI の `env.ts` に移す（R2）
- api・worker・cron は、どれも `env.DATABASE_URL`・`env.DATABASE_REPLICA_URL` を渡し、api・worker は `env.REDIS_URL` も渡す（要件 14）。worker・cron の `env.ts` に、api と同じく任意の `DATABASE_REPLICA_URL` を足し、worker・cron の `CLAUDE.md` の env の表にも足す
- app の `env.ts` の `DATABASE_URL`・`REDIS_URL` を必須にし、`NODE_ENV=test` のときの例外を消す（D5）。worker の `DATA_WAREHOUSE_URL` も、`DATA_WAREHOUSE_TYPE` が `clickhouse` のときは `NODE_ENV` によらず必須にする（D11）。api の `env.ts` から `DB_NAME` を消す（D6）
- `packages/eslint-config/db-boundary.js` の許可リストの `CreateDrizzleClientOptions` を `DrizzleClientConfig` に直す
- redis・db の README の使い方の例に `url` を足す。`docs/tech-stack/drizzle.md` の「または `DATABASE_REPLICA_URL`」と、`scripts/deploy/seed-secrets.sh` の「createRedisClient が process.env.REDIS_URL を見る」を、app の `env.ts` が読んで渡す形に直す

#### db の CLI の env

- `packages/db/migrate/env.ts`（新規）を、data-warehouse の CLI の `env.ts` と同じ形（Zod で検証し、失敗したら exit 1）で作る。`migrate/` は CLI の実体を置く場所で、lint と型の検査もかかっている
- 読む env: `DATABASE_URL`（既定はローカルの docker compose の URL）・`DB_NAME`（任意。あれば DB 名を置き換える）・`DRIZZLE_MIGRATIONS_DIR`（drizzle.config が読んでいる）・`NODE_ENV`（seed が読んでいる）。CLI の既定値は、data-warehouse の CLI と同じく「`.env` を置かずに動く値」にする
- `migrate/migrate.ts`・`drizzle/drizzle.config.ts`・`drizzle/seed.ts`・`drizzle/create-admin.ts` は、この `env.ts` の値を使う。`zod` を db の dependencies に足す（data-warehouse と同じ版）

#### api のテスト

- `test/vitest.setup.ts` は `DB_NAME` を書き換える代わりに、`REDIS_URL` と同じく `DATABASE_URL` の DB 名を `project-template_test` に書き換える（D6）
- `test/controller/setup.ts` は api の `env.ts` の `DATABASE_URL`・`REDIS_URL` を factory に渡す。`replicaUrl` は渡さない（`.env.local` に replica を書いても、テストが開発用の DB を読まないようにするため）
- `test/controller/setup.test.ts`（守りのテスト）は、`DB_NAME` ではなく `DATABASE_URL` の DB 名を差し替えて setup を読み直す。`test/vitest.setup.test.ts` も `DATABASE_URL` の書き換えを確かめる形に直す
- `pnpm test` の `DB_NAME=project-template_test` は残す（db の CLI の migrate が読む）

### 方針から外れてよい条件

- 例外の表のもの（otel・redis と db の `type`・logger・作るものが無い package・CLI の env）
- package の中のテストは、実装のファイルを直接 import してよい（export しないだけで、実装は package の中にある）

### やらないこと

| やらないこと | 理由 | 着手するきっかけ |
|---|---|---|
| dev・min・prd に `DATABASE_REPLICA_URL` を渡す（Terraform の `secret_keys`・deploy の workflow） | replica の DB をまだ作っていない。app は値があれば使い、無ければ primary だけで動く | replica を作るとき |
| queue の実装を選ぶ env（`QUEUE_TYPE` など）を足す | 実装が BullMQ だけで、環境ごとに替えない。app は `src/index.ts` の `QueueConnection` に `type: "bullmq"` を 1 回だけ書く | 2 つ目の実装を足すとき |
| `@repo/redis` の `Redis` 型を `RedisClient` に改名し、factory の名前と揃える | ioredis の型の名前をそのまま使っていて、9 か所の import が変わるだけで使い方は変わらない | ioredis 以外の client に替えるとき |
| app の `env.ts` の `LOGGER_TYPE` を logger に渡す | logger は例外（env を直接読む）。`LOGGER_TYPE` の検証は起動時に値の誤りを知らせるために残す | — |
| storage を app で使う | 使う app が無い | 画像などを保存する機能を足すとき |
| worker の `src/index.ts` の `url: env.DATA_WAREHOUSE_URL ?? ""` をやめる | Zod の `superRefine` は型を絞らないので、`clickhouse` のときに必須と検証しても型は `string` か `undefined` のまま残る。やめるには `env.ts` を `type` ごとの union（`discriminatedUnion`）で書き直す必要があり、issue の目的から外れる | app の `env.ts` の書き方を見直すとき |

### 観点

| 観点 | 設計 |
|---|---|
| 画面 | 対象外（web・admin・mobile は `@repo/api-schema` だけを使い、この変更の package を import しない） |
| API | 対象外（契約も挙動も変えない） |
| テーブル | 対象外 |
| 処理の流れ | 変えない。変わるのは api・worker の `src/index.ts` で実装を作る書き方だけ |
| 自動リトライ | 変えない（BullMQ の `attempts`・`backoff` は実装に残る） |
| 冪等性 | 対象外（ジョブの処理を変えない） |
| 同時実行 | 変えない（`concurrency` を consumer の config で渡す） |
| 権限 | 対象外 |
| 失敗したとき | api は今まで `DATABASE_URL`・`REDIS_URL` が無いと package の既定値（localhost）に繋ぎにいったが、`env.ts` の検証で起動時に exit 1 になる（D5）。worker・cron は `NODE_ENV=test` のときも必須になる |
| 既存データの移行 | 対象外 |
| ログと監視 | 変えない（DB・Redis の `onError`、queue のログ、`bullmq.queue.jobs` の記録は同じ実装のまま） |
| リリースと戻し方 | dev・min・prd はどれも api・worker に `DATABASE_URL`・`REDIS_URL`、cron・migration に `DATABASE_URL` を渡しているので、インフラの変更は要らない（C2）。戻すときは PR を revert する |
| テスト | 既存のテストが通ること。api のテストは DB・Redis の繋ぎ先の決め方を変え（D6）、tracker の fake と logger の spy の付け方を変える（D3・D4）。factory は switch だけなのでテストを足さない |

<details><summary>コード・ドキュメント（2 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C1 | `packages/data-warehouse/src/create-data-warehouse.ts:9` | 真似る形。`type` の union の config と、switch で実装を選ぶ factory |
| C2 | `infra/terraform/aws/env/{dev,prd}/main.tf` の `secret_keys`、`infra/terraform/aws/env/min/main.tf` の `secret_keys`、`.github/workflows/deploy-aws-min.yml:385` | api・worker・cron・migration に渡す secret の一覧 |

</details>

## PR の分け方

R1 のとおり、どの PR も #164 の merge の後に main から切る（#164 は 2026-12-29 に merge 済み。main は `87a6fa0a`）。

| PR | 作るもの | 前提の PR |
|---|---|---|
| 1 | queue: `createJobQueue`・`createJobConsumer`・`createJobCountsRecorder` を足し、BullMQ の実装の export をやめる。api・worker を factory に替え、queue の README・`apps/worker/CLAUDE.md`・`docs/tech-stack/bullmq.md` を直す | #164 |
| 2 | events: `createEventTracker` を足し、実装の class の export をやめる。api を factory に替え、`FakeEventTracker` を api のテストに移す。events の README を直す | PR 1 |
| 3 | data-warehouse・storage・logger: 実装の class の export をやめる。logger を spy できる形にし、api のテスト 2 ファイルを直す。各 README と `apps/worker/CLAUDE.md` を直す | #164 |
| 4 | redis・db: `url` を必須にして env を読まないようにし、config の型を改名する。api・worker・cron に `replicaUrl` を渡す。app の `env.ts`（worker の `DATA_WAREHOUSE_URL` を含む）・api のテストの繋ぎ先・db の CLI の `env.ts`・lint の許可リスト・各 README・worker と cron の `CLAUDE.md` の env の表・`docs/tech-stack/drizzle.md`・`seed-secrets.sh` のコメントを直す | #164 |
| 5 | docs: ルートの `CLAUDE.md` の「packages/ の決まり」と表の行、`packages/README.md` | PR 1〜4 |

## 質問

### D1 — queue のジョブの数の記録（`startJobCountsRecorder`）をどう扱うか

BullMQ の Queue を queue ごとに作り、一定の間隔で queue の状態ごとのジョブの数をメトリクスに記録する。worker が OTel の SDK を起動しているときだけ、全 queue の分を 1 つ作り、shutdown で consumer を全部閉じた後に止める。止めるための型 `JobCountsRecorder`（`close` だけ）は `bullmq/` にある。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | queue の 3 つ目の factory にし（`type: "bullmq"` と `redis`・`queueNames`・`intervalMs`）、`JobCountsRecorder` を実装に依らない型として `types.ts` に移す **（推奨）** | 揃える形のとおりになり、例外が増えない。worker の作り方・止める順は今のまま | 実装を足すとき、その実装に数える手段が無ければ、何もしない実装（`type: "none"`）が要る |
| b | consumer の config に記録の間隔を持たせ、consumer が自分の queue の数を記録する | worker で作るものが 1 つ減り、記録のための queue 名の一覧が要らなくなる | queue ごとにタイマーと Queue ができる。記録を止める順（今は consumer を全部閉じた後）が consumer の中に入り、今の挙動が変わる |
| c | BullMQ だけのものとして今の export のまま残し、例外に書く | 変更が無い | worker が BullMQ の関数を直接呼ぶまま残り、完了条件（queue が実装を export しない）を満たさない |

> **推奨は a。** 要件 2・3 と完了条件を、今の挙動を変えずに満たせるため。

D1 で案 b になったため、変わった細部を D8・D9 で聞き直す。

**回答**: b（2026-12-29）。同じ日に a に変更（「a の方が綺麗になるなら a でもいい」。a の方が、処理と観測の役割が分かれたままで、今の挙動を変えず、consumer の config に BullMQ だけの設定が混ざらないため）

### D2 — 処理する側の factory と、ジョブの数の記録の factory の名前を、`create` にするか `start` にするか

どちらも作った時点で動き出す（BullMQ の Worker は作るとジョブの取り出しを始め、記録はタイマーを始める）。今の実装の名前は `startBullMQWorker`・`startJobCountsRecorder`。otel にも `startTelemetry` がある。D1 で a 以外になったときは、記録の名前は関係なくなる。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `createJobConsumer`・`createJobCountsRecorder` **（推奨）** | 決まりの「`create<作るもの>` が interface を返す」のままで、config の型の名前（`JobConsumerConfig`）とも揃う | 作った時点で動き出すことが名前から読めない（説明コメントに書く） |
| b | `startJobConsumer`・`startJobCountsRecorder` | 作った時点で動き出すことが名前で分かる | 決まりに「作った時点で動き出すものは `start`」の例外が要る |

> **推奨は a。** issue の目的が形を揃えることなので、例外を増やさない方を重く見た。

**回答**: a（2026-12-29）

### D3 — api のテストが使う `FakeEventTracker` をどこに置くか

使うのは api のテストだけ（今は 8 ファイル、#164 の後は 10 ファイル）。今は events の index から export していて、本番のコードからも import できる。worker のテストは、`DataWarehouse` の fake を `vi.fn` でテストの中に書いている。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | api の `test/fake-event-tracker.ts` に移し、events からは消す（events の fake のテストも消す） **（推奨）** | events の export が決まりどおりになる。fake をテストの側に置く、worker と同じ形 | ほかの app で要るようになったら、その app にも書く（そのとき b に移す） |
| b | events に `@repo/events/testing` の入口（package.json の `exports`）を足し、そこから export する | fake が interface の隣に残り、interface を変えたときに一緒に直せる | この 1 つのために、package.json の `exports`・build・lint の import 境界の確認が増える |
| c | 今のまま index から export し、例外に書く | 変更が無い | 「実装の class を export しない」の例外が増える |

> **推奨は a。** 使うのが api だけで、fake は 30 行ほどなので、仕組みを足さずに済む方を重く見た。

**回答**: a（2026-12-29）

### D4 — logger の export を絞った後、テストで logger の呼び出しをどう確かめるか

api の middleware のテスト 2 ファイルが `vi.spyOn(LoggerFactory.getLogger(), …)` で確かめている。`logger` は Proxy なので `vi.spyOn(logger, …)` は落ちる（1-research.md の「テストが env・実装の class に頼っているところ」）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `logger` を Proxy から、4 つのメソッドが呼ばれたときに実体を作ってそこに渡す object に変え、テストは `vi.spyOn(logger, "warn")` にする。`LoggerFactory` は export しない **（推奨）** | テストが package の中の作りを知らずに済む。最初に使った時点で作るのは今と同じ | logger の中を変える。`ILogger` にメソッドを足したら、この object にも足す |
| b | テストで `vi.mock("@repo/logger")` し、`logger` を `vi.fn` の object に差し替える | logger を変えない | テストのファイルごとに mock を書き、ほかの export（`logContext`）を残す書き方も要る |
| c | `LoggerFactory` の export を残し、logger の例外に含める | 変更が無い | issue の表で「関数ではなく class」と挙げているものが残る |

> **推奨は a。** 要件 4・5 を、テストの書き方を増やさずに満たせるため。

**回答**: a（2026-12-29）

### D5 — app の `DATABASE_URL`・`REDIS_URL` を、必須にするか既定値を持たせるか

factory に `url` を必ず渡すので、`env.ts` の値を `string` にする必要がある。今は api が任意（package の既定値に繋ぐ）、worker・cron が `NODE_ENV=test` のときだけ任意。ローカルの値は api・worker・cron の `.env.local` にあり、dev・start のスクリプトはどれも dotenvx で読む。dev・min・prd も全部の app に渡している。worker・cron のテストは `env.ts` を読まず、api のテストは vitest.setup.ts で値を入れる（D6）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | どの app も必須にする。既定値を持たず、`NODE_ENV=test` のときの例外も消す **（推奨）** | 設定の漏れが起動時の検証で分かる。worker・cron の今の決まりから test の例外を消すだけで済む | `.env.local` を読まずに起動すると落ちる |
| b | `env.ts` にローカルの docker compose の URL を既定値として持たせる | 何も設定しなくても手元で動く | 本番で設定が漏れても、localhost に繋ぎにいって起動してしまう。同じ既定値を 3 つの app に書く |
| c | worker・cron の形（`NODE_ENV=test` のときだけ任意）に api も揃え、`undefined` のときに factory の手前で値を補う | 今の worker・cron の決まりのまま | `undefined` を補う処理と既定値が app ごとに要る |

> **推奨は a。** 本番で設定が漏れたときに、起動時に止まる方を重く見た。

**回答**: a（2026-12-29）

### D6 — api のテストで、test 用の DB への切り替えをどこでするか

今は vitest.setup.ts が `DB_NAME=project-template_test` にし、package が `DATABASE_URL` の DB 名を置き換えている。package が env を読まなくなるので、どこかで置き換える必要がある。`REDIS_URL` は vitest.setup.ts が URL の DB 番号を直接書き換えている。`pnpm test` の migrate（db の CLI）は、これまでどおり CLI の `env.ts` が `DB_NAME` を読む。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | vitest.setup.ts が `DATABASE_URL` の DB 名を `project-template_test` に書き換え、テストの setup は api の `env.ts` の値を渡す。api の `env.ts` から `DB_NAME` を消す **（推奨）** | `REDIS_URL` と同じやり方になる。api の本体から、テストのための `DB_NAME` が消える | 守りのテスト（setup.test.ts）と vitest.setup.ts のテストを、`DATABASE_URL` を差し替える形に直す |
| b | api の `env.ts` に `DB_NAME` を残し、`env.ts` の中で `DATABASE_URL` の DB 名を置き換えた値を作る | テストの setup は `env.ts` の値を渡すだけ | テストのためだけの仕組みが本体の `env.ts` に残る |
| c | db に、URL の DB 名を置き換える関数を export し、テストの setup で使う | 置き換える処理を db の CLI と共有できる | db の export に、factory でも型でもない関数が増える |

> **推奨は a。** api の本体にテストのための値を残さず、Redis と同じやり方に揃えられるため。

**回答**: a（2026-12-29）

### D7 — PR の分け方は「PR の分け方」の 5 つでよいか

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 5 つ（queue・events・export の整理・redis と db・決まりの文書） **（推奨）** | 1 つの PR で見るものが 1 つの関心ごとに収まる。PR 3・4 は PR 1・2 を待たずに出せる | api の `src/index.ts` を 3 つの PR で直すので、後から merge する方で順に取り込む |
| b | 3 つ（queue と events の factory／export の整理と redis・db／決まりの文書） | PR の数が減る | 2 つ目の PR が、テストの繋ぎ先の変更と export の整理を一緒に持ち、大きくなる |
| c | 1 つ | 一度で終わる | 差分が 60 ファイルほど（見積もり）になり、見落としやすい |

> **推奨は a。** レビューで見るものを PR ごとに 1 つに絞れるため。

**回答**: a（2026-12-29）

### D8 — ジョブの数の記録の間隔を、consumer の config のどこに置くか

D1 を a に変えたので要らなくなった（記録は consumer の config に入らない）。

D1 で b になり、consumer が自分の queue のジョブの数を記録する。記録するメトリクス（`bullmq.queue.jobs`）は BullMQ が出すもので、BullMQ の Queue の機能で数える。config は、実装に依らない値（`queueName`・`processor`・`concurrency`）に、`type` ごとに要る値を足した union。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | BullMQ の部分（`{ type: "bullmq", redis, jobCountsRecordIntervalMs? }`）に置く **（推奨）** | ほかの実装を足しても、数を記録する義務を負わせない。BullMQ のメトリクスであることが config から分かる | 実装を替えると記録の設定も無くなる（替えた先で数えたければ、その `type` に足す） |
| b | 実装に依らない部分（`queueName`・`processor`・`concurrency` と並べる）に置く | どの実装でも同じ設定で記録できる | 数える手段が無い実装でも受け取ることになり、無視すると、設定が黙って効かない |

> **推奨は a。** 実装に依らない部分には、どの実装でも意味のある値だけを置く方を重く見た。

**回答**: 不要（D1 を a に変えたため）

### D9 — worker の `QUEUE_NAMES` をどうするか

D1 を a に変えたので要らなくなった（`QUEUE_NAMES` は今と同じく記録と起動のログに使う）。

`QUEUE_NAMES` は、ジョブの数の記録と、起動のログ（`worker started` の `queues`）に使っている。D1 で b になると、記録は consumer ごとになり、残る使い道は起動のログだけになる。`apps/worker/CLAUDE.md` の新 Queue の追加の手順 5 は「`QUEUE_NAMES` に queue 名を足す。この一覧の queue だけ記録する」。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `QUEUE_NAMES` を消し、consumer を作ったときに queue の package が queue 名と `concurrency` を info のログに出す。worker の起動のログから `queues` を外す **（推奨）** | queue を足すときに直すのが consumer の配列 1 か所になり、手順 5 が消える。どの queue を処理しているかはログに残る | 起動のログが queue ごとの行に分かれ、形が変わる |
| b | 起動のログのために `QUEUE_NAMES` を残す | 起動のログが今のまま | queue を足すときに 2 か所を直す手順が残る。足し忘れてもログが欠けるだけで気付きにくい |
| c | `QUEUE_NAMES` を消し、起動のログから `queues` を外すだけ | 一番小さい | どの queue を処理しているかがログから分からなくなる |

> **推奨は a。** queue を足すときの手順を 1 か所にでき、ログの情報も減らないため。

**回答**: 不要（D1 を a に変えたため）

### D10 — 「factory は env を読まない」を lint で止めるか

決まり 3 は、今の lint では止まらない。eslint の設定は、どの package も `@repo/eslint-config` を読み、package ごとの `eslint.config.js` で足せる（app が db の import を `db-boundary` で絞っているのと同じやり方）。`process.env` の読み取りは、ESLint の `no-restricted-properties` で止められる。package の `src/` で今 env を読んでいるのは、例外の logger と、この issue でやめる redis・db だけ。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | package の `src/` で `process.env` を読むと落ちる設定を eslint-config に足し、logger 以外の package の `eslint.config.js` で使う。CLI（`migrate/`・`clickhouse/`）は対象にしない **（推奨）** | 決まり 3 が lint で守られ、ルートの `CLAUDE.md` の「lint が強制するものは書かない」の考えに沿う | package を足すときに、その `eslint.config.js` にも足す。決まり 4（実装を export しない）はレビューで守るまま |
| b | lint は足さず、レビューで守る | 設定が増えない | package で env を読むコードが戻っても、気付けない |

> **推奨は a。** 決まりのうち機械で見分けられるものは、lint で止める方を重く見た。

**回答**: b（2026-12-29。「lint で止めなくて OK」）

### D11 — worker の `DATA_WAREHOUSE_URL` の `NODE_ENV=test` の例外も消すか

D5 で `DATABASE_URL`・`REDIS_URL` の `NODE_ENV=test` の例外を消す。worker の `env.ts` には、`DATA_WAREHOUSE_URL`（`DATA_WAREHOUSE_TYPE` が `clickhouse` のとき必須）にも同じ例外がある。worker のテストは `env.ts` を読まない。issue の範囲（redis・db）の外の行。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 消す（`clickhouse` のときは `NODE_ENV` によらず必須） **（推奨）** | worker の `env.ts` から `NODE_ENV=test` の例外が無くなり、外部サービスの URL の決まりが 3 つとも揃う | issue の範囲の外の行を直す（PR 4 に入れる） |
| b | 今のまま残す | 範囲を広げない | 同じ `env.ts` の中で、URL によって test の例外の有無が違う |

> **推奨は a。** D5 と同じ理由（設定の漏れを起動時に止める）が、そのまま当てはまるため。

**回答**: a（2026-12-29。「a で統一しよ」）
