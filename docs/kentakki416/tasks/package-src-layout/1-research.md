# 調査 — packages の src の型と定数を types/・const/ に揃える

- 確かめたリビジョン: project-template `origin/main`（`439b941c`、2026-12-30）

## 要件

1. packages の `src/` の型と定数を、`domain/core` と同じく `types/`・`const/` に置く
2. 何を `types/`・`const/` に置き、何を元のファイルに残すかを決まりにし、ルートの `CLAUDE.md` の「packages/ の決まり」に書く
3. `src/` の直下に、型だけ・定数だけのファイルを増やさない。移すことで、ファイルの数を増やさない
4. logger の interface の名前と置き場所を、ほかの package と揃える
5. 挙動は変えない

<details><summary>元の文</summary>

ユーザーの依頼（2026-12-30）: 「packages配下のsrcのディレクトリ構造にもtypesやconstを用意する方針はどうですか？そこまで問題ではないですが、統一されていたほうがファイルが無限に防げるのを抑えれます。またLoggerのinterafaceもlogger.tsに移動できますし、typesにあっても良いはずです。ちょっとこのinterfaceについては設計が必要です。type.tsとconst.tsはtypes/const/配下に入れた方がファイルの数が増えるのを抑えれるはずです」

設計の案をチャットで出した後の返事（2026-12-30）: 「おっけい、推奨でおk」

</details>

## 今の実装

### 範囲

`packages/` の各 package の `src/`。package のコマンド（db・data-warehouse の migrate）と `test/` は含めない。`apps/` は含めない。

### 挙動

型と定数の置き場所は package ごとに違う。`domain/core` と queue だけが `types/` を持つ。

| package | interface・型 | 定数 | 出典 |
|---|---|---|---|
| domain/core（比べる先） | `types/` に 1 トピック 1 ファイル。`types/index.ts` は無く、`src/index.ts` が名前で export する。`const/` の定数から作る型（`AuthProvider`）は `types/` に置く | `const/` に 1 トピック 1 ファイル（取りうる値を並べた定数だけ） | C1、C2 |
| queue | `types/` に 4 ファイル（積む側・処理する側・ジョブの数の記録・`QueueConnection`）。factory の config（`JobQueueConfig` など）は factory のファイル | ジョブの定義（Queue 名・payload の型・jobId を作る関数）は `jobs/` にジョブごと | C3、C4 |
| logger | `interface.ts`（`ILogger`・`LogMetadata`）、`context.ts`（`LogContext` と `logContext`）、`const.ts`（`LoggerType`）。`NodeEnv` を pino と winston の実装がそれぞれ同じ形で定義している | `const.ts`（`LOGGER_TYPE`・`NODE_ENV`・`LOG_LEVEL`）。`redact.ts` の定数は `redact.ts` だけで使う | C5、C6、C7、C8 |
| storage | `storage.ts`（`Storage`）。config は factory のファイル | 無い | C10 |
| data-warehouse | `data-warehouse.ts`（`DataWarehouse`）。config は factory のファイル。`ClickHouseConfig` は ClickHouse の実装のファイルにあり、factory の config も使う | 無い | C10、C14 |
| events | `tracker.ts`（`EventTracker`）・`event.ts`（`TrackEventInput`・`EventSource`）。config は factory のファイル | 無い | C11 |
| errors | `result.ts` に型（`ApiError`・`ApiErrorType`・`Result`）と関数（`ok`・`err` など）がある | 無い | C12 |
| otel | `telemetry.ts` に `TelemetryLogLevel`・`StartTelemetryOptions`。`node-sdk.ts` も使う | どれも 1 つのファイルの中だけで使う | C13 |
| redis・db | `client.ts` に config と client の型。db の `DrizzleClient`・`DrizzleTransaction` は、client を作る関数の戻り値から作る | 無い | C15 |

logger の interface について:

| 条件 | 起きること | 出典 |
|---|---|---|
| packages の interface の名前 | `I` が付くのは `ILogger` だけ。ほかは `Storage`・`DataWarehouse`・`EventTracker`・`JobQueue`・`JobConsumer` | C5、C10、C11、C3 |
| lint の命名の決まり | 型の名前は PascalCase であることだけを見る。`I` を付けることは禁止も強制もしていない | C16 |
| `ILogger`・`LogMetadata`・`LogContext` の使われ方 | `@repo/logger` から export しているが、logger の外では import されていない（`apps`・`packages`・`domain` を grep して 0 件）。app が使うのは `logger` と `logContext` だけ | C9 |
| app で `I` が付く interface | api の `IGoogleOAuthClient` がある | C17 |

### 未確認のこと

なし。

<details><summary>コード・ドキュメント（17 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C1 | `domain/core/src/index.ts:1` | `const/`・`rules/`・`types/` のファイルから名前で export する |
| C2 | `domain/core/src/types/auth-provider.ts:1` | `const/` の定数から型を作る |
| C3 | `packages/queue/src/types/job-queue.ts:1`・`job-consumer.ts:1`・`job-counts-recorder.ts:1`・`queue-connection.ts:1` | queue の interface と型 |
| C4 | `packages/queue/src/create-job-queue.ts:5` | factory の config を factory のファイルに置く |
| C5 | `packages/logger/src/interface.ts:3` | `ILogger` と `LogMetadata` |
| C6 | `packages/logger/src/const.ts:1` | `LOGGER_TYPE`・`LoggerType`・`NODE_ENV`・`LOG_LEVEL` |
| C7 | `packages/logger/src/context.ts:3` | `LogContext` と `logContext`（`AsyncLocalStorage`） |
| C8 | `packages/logger/src/pino-logger.ts:8`・`winston-logger.ts:8` | 同じ `NodeEnv` を 2 か所で定義する |
| C9 | `packages/logger/src/index.ts:1` | `logContext`・`LogContext`・`ILogger`・`LogMetadata`・`logger` を export する |
| C10 | `packages/storage/src/storage.ts:4`・`packages/data-warehouse/src/data-warehouse.ts:4` | `Storage`・`DataWarehouse` |
| C11 | `packages/events/src/tracker.ts:6`・`event.ts:6` | `EventTracker`・`TrackEventInput`・`EventSource` |
| C12 | `packages/errors/src/result.ts:4` | `ApiError`・`ApiErrorType`・`Result` と、`Result` を作る関数 |
| C13 | `packages/otel/src/telemetry.ts:6`・`node-sdk.ts:29` | `TelemetryLogLevel`・`StartTelemetryOptions` を 2 つのファイルで使う |
| C14 | `packages/data-warehouse/src/clickhouse/clickhouse-data-warehouse.ts:7`・`create-data-warehouse.ts:6` | `ClickHouseConfig` を実装と factory の config で使う |
| C15 | `packages/db/src/drizzle/client.ts:37` | `DrizzleClient` を client を作る関数の戻り値から作る |
| C16 | `packages/eslint-config/common-rules.js:23` | `typeLike` は PascalCase だけを見る |
| C17 | `apps/api/src/client/google-oauth.ts:30` | `IGoogleOAuthClient` |

</details>

## 質問

なし。方針と細部は、チャットで出した案に「推奨でおk」と回答をもらった（[2-design.md](2-design.md) の D1〜D5）。
