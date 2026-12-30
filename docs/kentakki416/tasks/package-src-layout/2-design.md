# 設計 — packages の src の型と定数を types/・const/ に揃える

前提: [1-research.md](1-research.md)

## 設計

### 決まり

ルートの `CLAUDE.md` の「packages/ の決まり」に 7 として足す。理由と採らなかった案は `packages/README.md` に書く（「ドキュメント」の節）。

- `types/` に置く型：interface と、package の外に export する型。package の中の 2 つ以上のファイルで使う型。`const/` の定数から作る型。interface の名前に `I` を付けない（D3）
- `const/` に置く定数（値だけを持つもの。リテラル・`as const` のオブジェクトと配列）：package の外に export する定数。package の中の 2 つ以上のファイルで使う定数。enum 的な定数（取りうる値を並べ、そこから型を作るもの。型を作らない値の並び〈logger の伏せるキーの一覧など〉は含めない）
- 上の 2 つに当たっても `types/`・`const/` に置かないもの：factory の config の型（`StorageConfig` など）は factory のファイルに、config に含める実装ごとの config（`ClickHouseConfig`）はその実装のファイルに置く（D1）。package が正本を持つ定義（queue のジョブの定義・db のテーブルの定義）は、定数・型・関数をまとめて専用のディレクトリに置く。redis・db がライブラリの client から作る型（`DrizzleClient` など）は、client のファイルに置く。package の中で作るインスタンス（`logger`・`logContext` など）は、作るファイルに置く
- どれにも当たらないもの（1 つのファイルでしか使わず、package の外に export しない型・定数）は、使うファイルに書く
- `types/`・`const/` は 1 トピック 1 ファイルにし、ファイル名は interface かトピックの名前を kebab-case にする（`EventTracker` なら `types/event-tracker.ts`、logger の定数なら `const/logger.ts`）。`index.ts` は置かない（D2）。置くものが無い package には作らない

### package ごとの変更

ファイルを移す・名前を変えるだけで、中身は変えない。logger だけ、`ILogger` を `Logger` に改名し、2 か所の `NodeEnv` を 1 つにする。

| package | 変更 | 変更の後の `types/`・`const/` |
|---|---|---|
| logger | `interface.ts` を `types/logger.ts` に移し、`ILogger` を `Logger` に改名する。`context.ts` の `LogContext`、`const.ts` の `LoggerType`、pino・winston の実装の `NodeEnv` も `types/logger.ts` に移す。`const.ts` を `const/logger.ts` に移す。`context.ts` には `logContext` だけが残る | `types/logger.ts`（`Logger`・`LogContext`・`LogMetadata`・`LoggerType`・`NodeEnv`）、`const/logger.ts`（`LOG_LEVEL`・`LOGGER_TYPE`・`NODE_ENV`） |
| storage | `storage.ts` を `types/storage.ts` に移す | `types/storage.ts`（`Storage`） |
| data-warehouse | `data-warehouse.ts` を `types/data-warehouse.ts` に移す。`ClickHouseConfig` は実装のファイルに残す | `types/data-warehouse.ts`（`DataWarehouse`） |
| events | `tracker.ts` を `types/event-tracker.ts` に、`event.ts` を `types/event.ts` に移す | `types/event-tracker.ts`（`EventTracker`）、`types/event.ts`（`EventSource`・`TrackEventInput`） |
| errors | `result.ts` の型を `types/result.ts` に移す。関数は `result.ts` に残す | `types/result.ts`（`ApiError`・`ApiErrorType`・`Result`） |
| otel | `telemetry.ts` の型を `types/telemetry.ts` に移す。関数と定数は残す | `types/telemetry.ts`（`StartTelemetryOptions`・`TelemetryLogLevel`） |
| queue | 変えない（決まりに合っている） | 今の `types/` の 4 ファイル |
| redis・db | 変えない（config と、client から作る型だけ） | 無い |

- `types/` のファイルの名前は、「決まり」のとおり interface かトピックの名前を kebab-case にしたもの（`Storage` → `storage.ts`、`EventTracker` → `event-tracker.ts`）。queue の `types/` と同じ
- 各 package の `src/index.ts` は、export する名前を変えず（logger の `ILogger` を除く）、import 元のパスだけを直す
- 1 つのファイルの中だけで使う型・定数（logger の `redact.ts` の定数、otel の `MIN_SEVERITY_BY_LOG_LEVEL`・`LOG_BATCH_PROCESSOR_ENV_NAMES`・`LogBatchProcessorConfig`、storage の `CONTENT_TYPE_BY_EXT` など）は動かさない

### logger の interface

- 名前は `Logger` にする（D3）。型の `Logger` と本体の `logger` は大文字と小文字が違うので、名前はぶつからない。pino は `pino.Logger`、winston は `createLogger` の戻り値の型で使っていて、`Logger` を import していない
- 置き場所は `types/logger.ts`（D3）。`logger.ts` に置くと、`logger.ts` が 4 つの実装を import し、実装は `logger.ts` から型を import するので、import が循環して見える
- `Logger`・`LogMetadata`・`LogContext` の export は残す（D4）。「packages/ の決まり」の 6 の「interface が受け渡す型」に当たる
- メソッドとその説明コメントは変えない

<details><summary>コード例（1 件）</summary>

`packages/logger/src/types/logger.ts`:

```ts
import type { LOGGER_TYPE, NODE_ENV } from "../const/logger"

export interface LogContext {
  adminId?: number
  requestId?: string
  userId?: number | string
}

export type LogMetadata = Record<string, unknown>

export type LoggerType = typeof LOGGER_TYPE[keyof typeof LOGGER_TYPE]

export type NodeEnv = typeof NODE_ENV[keyof typeof NODE_ENV]

export interface Logger {
  // 今の ILogger の 4 つのメソッドと説明コメントをそのまま写す
}
```

</details>

### ドキュメント

| ファイル | 変えること |
|---|---|
| ルートの `CLAUDE.md` | 「packages/ の決まり」に 7 を足す（「決まり」の節の内容）。6 の例外の項目には足さない |
| `packages/README.md` | 「設計思想」に、型と定数を `types/`・`const/` に置く理由と、採らなかった案（export する型をすべて `types/` に置く、package ごとに 1 ファイルにする）を足す |
| ルートの `README.md` | package の一覧の logger の行の `ILogger` を `Logger` にする |
| `packages/logger/README.md` | 冒頭の `ILogger` を `Logger` にする |
| `packages/data-warehouse/README.md` | 「構成」の図の `data-warehouse.ts` を `types/` にする |
| `packages/events/README.md` | コード例の 1 行目のコメントのファイル名（`tracker.ts`）を `types/event-tracker.ts` にする |

queue の README の「分け方」は、今も `types/` に interface と型を置くと書いてあるので変えない。

### 方針から外れてよい条件

- package が正本を持つ定義（queue の `jobs/`、db の `drizzle/schema/`）と、redis・db がライブラリの client から作る型（「決まり」の節）
- package のコマンド（`migrate/` など）と `test/`。app と同じく入口や検証のコードで、`src/` の決まりの対象にしない

### やらないこと

| やらないこと | 理由 | 着手するきっかけ |
|---|---|---|
| app（api・worker・cron）の `src/` に `types/` を作る | app の型の置き場所は別に検討している | app の `types/` の方針を決めるとき |
| api の `IGoogleOAuthClient` を改名する | app のコードで、packages の決まりの範囲の外 | app の型の決まりを見直すとき |
| 実装のファイル（logger の 4 つの実装、storage・events の実装）を `src/` の直下からディレクトリに移す | 今回は型と定数の置き場所だけを揃える。実装は data-warehouse の `clickhouse/`、queue の `bullmq/` のように、ファイルが増えた実装だけがディレクトリを持つ | `src/` の直下の実装が増えて探しにくくなったとき |
| logger の 3 つの実装（console・pino・winston）が呼ぶ、伏せる処理（`redactMetadata`・`redactSensitiveText`）を、実装の外の `logger` にまとめる | interface の役割（何を伏せてから実装に渡すか）が変わる。置き場所を揃える今回の目的と違う | logger の実装を足す・伏せる処理を変えるとき |
| `@repo/logger` の `dist/` に残っている古いファイル（`logger-factory.d.ts` など）を消す | `dist/` は git の管理の外で、build のたびに作り直される | — |

### 観点

| 観点 | 設計 |
|---|---|
| 画面 | 対象外（web・admin・mobile は `@repo/api-schema` だけを import する） |
| API | 対象外（package の中の置き場所だけを変え、api の挙動は変えない） |
| テーブル | 対象外（db は変えない） |
| 処理の流れ | 対象外（関数の中身は変えない） |
| 自動リトライ | 対象外（queue は変えない） |
| 冪等性 | 対象外（挙動を変えない） |
| 同時実行 | 対象外（挙動を変えない） |
| 権限 | 対象外（認証・認可のコードを変えない） |
| 失敗したとき | 対象外（エラーの扱いを変えない） |
| 既存データの移行 | 対象外（データを変えない） |
| ログと監視 | 変えない。logger は型の名前と置き場所だけを変え、出すログは同じ |
| リリースと戻し方 | 型と import のパスだけの変更で、ビルドの成果物の挙動は変わらない。戻すときは PR を revert する |
| テスト | 既存のテストが通ること。挙動を変えないので、テストは足さない。各 package のテストは、移したファイルを直接 import していない（`context.ts`・`telemetry.ts` の関数は元のファイルに残る） |

## PR の分け方

| PR | 作るもの | 前提の PR |
|---|---|---|
| 1 | packages: logger・storage・data-warehouse・events・errors・otel の型と定数を `types/`・`const/` に移し、`ILogger` を `Logger` に改名する。ルートの `CLAUDE.md` の「packages/ の決まり」に 7 を足し、`packages/README.md` に理由を足し、ルートと各 package の README を直す | 無い |

## 質問

### D1 — factory の config の型（`StorageConfig` など）を `types/` に移すか

config は factory の入力で、data-warehouse の config は実装の `ClickHouseConfig` を含む（1-research.md の C14）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 移さず、factory のファイルに残す **（推奨）** | factory と一緒に変わるものが同じファイルにある。`types/` が実装を import しない | 「export する型はすべて `types/`」とは言えず、決まりに例外の項目が 1 つ増える |
| b | 移す | export する型がすべて `types/` に集まる | `types/` が実装の `ClickHouseConfig` を import する。実装を変えると `types/` も変わる |

> **推奨は a。** `types/` に実装の事情を入れないため。queue も config を factory のファイルに置いている。

**回答**: a（2026-12-30）

### D2 — `types/` の中をどう分けるか

`domain/core` と queue は、1 トピック 1 ファイルで、`index.ts` を置いていない（1-research.md の C1・C3）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | トピックごとに 1 ファイル、`index.ts` は置かない **（推奨）** | `domain/core`・queue と同じ形。ファイルが小さい | 型の多い package では、ファイルが増える |
| b | package ごとに 1 ファイル（`types/index.ts`） | ファイルの数が最も少ない | `domain/core`・queue と形が違う。queue を直すか、queue だけ例外にする |

> **推奨は a。** 要件 1 の「`domain/core` と同じ」に合うため。

**回答**: a（2026-12-30）

### D3 — logger の interface の名前と置き場所

`I` が付く interface は packages では `ILogger` だけ（1-research.md の C5）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `Logger` に改名し、`types/logger.ts` に置く **（推奨）** | ほかの package の interface と形が揃う | logger の中の 6 ファイルの import を直す。README の 2 か所を直す |
| b | `ILogger` のまま `types/logger.ts` に移す | 差分が小さい | `I` 付きの名前が残り、ほかの package と揃わない |
| c | `logger.ts`（`logger` の本体と同じファイル）に置く | ファイルが 1 つ減る | `logger.ts` と実装の間で import が循環して見える。`types/` を作る決まりと合わない |

> **推奨は a。** 要件 4 の「ほかの package と揃える」に合うため。

**回答**: a（2026-12-30）

### D4 — `Logger`・`LogMetadata`・`LogContext` の export を残すか

どれも logger の外では import されていない（1-research.md の C9）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 残す **（推奨）** | 「packages/ の決まり」の 6（interface と受け渡す型を export する）に合う。app が logger を引数で受け取る関数を書くときに使える | 今は使われていない export が残る |
| b | export をやめる | 使われない export が無くなる | 決まりの 6 と食い違う。要るようになったら戻す |

> **推奨は a。** 決まりの 6 に合わせるため。

**回答**: a（2026-12-30）

### D5 — PR の分け方はこれでよいか

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 「PR の分け方」の表のとおり 1 本 **（推奨）** | 決まりと、決まりに合わせたコードが同じ PR に入る。ファイルを移すだけで挙動は変わらない | 差分のファイルの数が多い（40 前後） |
| b | package ごとに分ける | 1 本の差分が小さい | 決まりを足す PR と、決まりに合わせる PR の間で、コードが決まりと合わない状態が残る |

> **推奨は a。** 挙動が変わらず、レビューで見るのは移した先が決まりに合っているかだけなため。

**回答**: a（2026-12-30）
