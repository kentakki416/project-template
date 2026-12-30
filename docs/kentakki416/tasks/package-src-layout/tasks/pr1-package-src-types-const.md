# PR 1 — packages の型と定数を types/・const/ に移す

## 何をするか

logger・storage・data-warehouse・events・errors・otel の `src/` の型と定数を `types/`・`const/` に移し、`ILogger` を `Logger` に改名する。決まりをルートの `CLAUDE.md` に、理由を `packages/README.md` に書く。前の PR は無く、次の PR も無い。

## 対象

- packages の `src/`（queue・redis・db は変えない）
- 設計: [2-design.md の「決まり」「package ごとの変更」「logger の interface」「ドキュメント」](../2-design.md#設計)

## 処理の流れ

1. main から作業ブランチ（`refactor/package-src-types-const`）を切る
2. logger を直す
   1. `git mv src/interface.ts src/types/logger.ts` し、`ILogger` を `Logger` に改名する
   2. `context.ts` の `LogContext`、`const.ts` の `LoggerType`、`pino-logger.ts`・`winston-logger.ts` の `NodeEnv` を `types/logger.ts` に移す（`NodeEnv` は 1 つにする）
   3. `git mv src/const.ts src/const/logger.ts` する
   4. 実装 4 つ・`logger.ts`・`redact.ts`・`context.ts`・`index.ts` の import を直し、`implements ILogger` と `: ILogger` を `Logger` にする
3. storage・data-warehouse・events の interface と型のファイルを `git mv` で `types/` に移し、import を直す
4. errors の `result.ts`・otel の `telemetry.ts` から型だけを `types/result.ts`・`types/telemetry.ts` に切り出し、import を直す。関数と定数は元のファイルに残す
5. 各 package の `src/index.ts` の import 元のパスを直す。logger は `ILogger` の代わりに `Logger` を export する
6. `grep -rn "ILogger" apps packages domain --include='*.ts' | grep -v /dist/` が 0 件になることを確かめる
7. ドキュメントを直す（「変えるファイル」の表）
8. `pnpm lint:fix` を実行し、`coding-style` skill で差分を見直す
9. 「動作確認」を行う。失敗したら、移した先の import のパスと、`index.ts` の export 漏れを見直す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/logger/src/types/logger.ts` | 新規（`interface.ts` を移す） | `Logger`・`LogContext`・`LogMetadata`・`LoggerType`・`NodeEnv` |
| `packages/logger/src/const/logger.ts` | 新規（`const.ts` を移す） | `LOGGER_TYPE`・`NODE_ENV`・`LOG_LEVEL`。`LoggerType` は `types/logger.ts` へ移したので消す |
| `packages/logger/src/context.ts` | 変更 | `logContext` だけを残し、`LogContext` は `types/logger.ts` から import する |
| `packages/logger/src/{console,pino,winston,silent}-logger.ts` | 変更 | import 元と `implements Logger`。pino・winston の `NodeEnv` の定義を消して import する |
| `packages/logger/src/logger.ts` | 変更 | import 元と `Logger` への改名 |
| `packages/logger/src/redact.ts` | 変更 | `LogMetadata` の import 元 |
| `packages/logger/src/index.ts` | 変更 | `Logger`・`LogContext`・`LogMetadata` を `./types/logger` から export する |
| `packages/storage/src/types/storage.ts` | 新規（`storage.ts` を移す） | `Storage` |
| `packages/storage/src/{create-storage,local-storage,s3-storage,index}.ts` | 変更 | import 元 |
| `packages/data-warehouse/src/types/data-warehouse.ts` | 新規（`data-warehouse.ts` を移す） | `DataWarehouse` |
| `packages/data-warehouse/src/{create-data-warehouse,noop-data-warehouse,index}.ts`・`src/clickhouse/clickhouse-data-warehouse.ts` | 変更 | import 元。`ClickHouseConfig` は動かさない |
| `packages/events/src/types/event-tracker.ts` | 新規（`tracker.ts` を移す） | `EventTracker` |
| `packages/events/src/types/event.ts` | 新規（`event.ts` を移す） | `EventSource`・`TrackEventInput` |
| `packages/events/src/{create-event-tracker,noop-tracker,queue-tracker,index}.ts` | 変更 | import 元 |
| `packages/errors/src/types/result.ts` | 新規 | `ApiError`・`ApiErrorType`・`Result`（説明コメントごと移す） |
| `packages/errors/src/result.ts`・`index.ts` | 変更 | 型を消して import する。`index.ts` は型を `./types/result` から export する |
| `packages/otel/src/types/telemetry.ts` | 新規 | `StartTelemetryOptions`・`TelemetryLogLevel`（説明コメントごと移す） |
| `packages/otel/src/{telemetry,node-sdk,index}.ts` | 変更 | 型を消して import する。`index.ts` は型を `./types/telemetry` から export する |
| `CLAUDE.md` | 変更 | 「packages/ の決まり」に 7 を足す（コード例） |
| `packages/README.md` | 変更 | 「設計思想」に「型と定数を `types/`・`const/` に置く」を足す（コード例） |
| `README.md` | 変更 | package の一覧の logger の行の `ILogger` を `Logger` に |
| `packages/logger/README.md` | 変更 | 冒頭の `ILogger` を `Logger` に |
| `packages/data-warehouse/README.md` | 変更 | 「構成」の図の `data-warehouse.ts` を `types/` に |
| `packages/events/README.md` | 変更 | コード例のコメントの `tracker.ts` を `types/event-tracker.ts` に |

## 動作確認

- `pnpm build` が通る（`@repo/logger` などを import する api・worker・cron の型チェックを含む）
- `pnpm lint` が通る（import の順と、`index.ts` の export がファイル名の順になっていること）
- `pnpm test` が通る。特に、logger の `test/`（`logContext` を `../src/context` から import する）と、otel の `test/`（`../src/telemetry` の関数を import する）が、移した後も通ること
- `git status` で、`interface.ts`・`const.ts`・`storage.ts`・`data-warehouse.ts`・`tracker.ts`・`event.ts` が rename として出ていること（`git mv` で移したこと）
- `grep -rn "ILogger" apps packages domain --include='*.ts' --include='*.md' | grep -v /dist/` が 0 件
- 各 package の `src/` の直下に、型だけ・定数だけのファイルが残っていないこと（`ls packages/*/src`）

<details><summary>コード例</summary>

ルートの `CLAUDE.md` の「packages/ の決まり」の 6 の後:

```markdown
7. `src/` の型と定数は、次のように置く。理由は [`packages/README.md`](packages/README.md)
   - `types/` に置く型：interface と、package の外に export する型。package の中の 2 つ以上のファイルで使う型。`const/` の定数から作る型。interface の名前に `I` を付けない
   - `const/` に置く定数（値だけを持つもの。リテラル・`as const` のオブジェクトと配列）：package の外に export する定数。package の中の 2 つ以上のファイルで使う定数。enum 的な定数（取りうる値を並べ、そこから型を作るもの。型を作らない値の並び〈logger の伏せるキーの一覧など〉は含めない）
   - 上の 2 つに当たっても `types/`・`const/` に置かないもの：factory の config の型（`StorageConfig` など）は factory のファイルに、config に含める実装ごとの config（`ClickHouseConfig`）はその実装のファイルに置く。package が正本を持つ定義（queue のジョブの定義・db のテーブルの定義）は、定数・型・関数をまとめて専用のディレクトリに置く。redis・db がライブラリの client から作る型（`DrizzleClient` など）は client のファイルに置く。package の中で作るインスタンス（`logger`・`logContext` など）は、作るファイルに置く
   - どれにも当たらないもの（1 つのファイルでしか使わず、package の外に export しない型・定数）は、使うファイルに書く
   - `types/`・`const/` は 1 トピック 1 ファイルにし、ファイル名は interface かトピックの名前を kebab-case にする（`EventTracker` なら `types/event-tracker.ts`、logger の定数なら `const/logger.ts`）。`index.ts` は置かない（`domain/core` と同じ）。置くものが無い package には作らない
```

`packages/README.md` の「設計思想」の「factory で作らせる」の後:

```markdown
### 型と定数を `types/`・`const/` に置く

「packages/ の決まり」の 7 で、型と定数の置き場所を決めているのは、次の理由からです。

- **型と定数を探す場所が、どの package でも `domain/core` と同じになる。** `src/` の直下には factory と実装だけが並び、型だけ・定数だけのファイルが増えていきません
- **factory の config は `types/` に置かない。** config は factory の入力で、実装の config を含みます。`types/` に置くと、`types/` が実装を import し、実装を変えたときに `types/` も変わります
- **1 つのファイルでしか使わないものは、そのファイルに書く。** 分けると、読むときに 2 つのファイルを行き来することになります

採らなかった案:

- **export する型をすべて `types/` に置く（config も）。** 上の理由で、`types/` が実装に依存します
- **package ごとに `types/` を 1 ファイルにする。** ファイルの数は最も少なくなりますが、`domain/core`・queue と形が違います
```

`packages/otel/src/index.ts`:

```ts
export {
  isTelemetryStarted,
  shutdownTelemetry,
  startTelemetry,
} from "./telemetry"
export type { StartTelemetryOptions, TelemetryLogLevel } from "./types/telemetry"
```

</details>
