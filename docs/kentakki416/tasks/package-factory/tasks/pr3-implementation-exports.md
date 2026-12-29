# PR 3 — data-warehouse・storage・logger: 実装の class の export をやめる

## 何をするか

data-warehouse・storage・logger の index から、実装の class（と、package の外で使われていない定数・型）を外す。logger は Proxy をやめ、テストが `vi.spyOn(logger, …)` で呼び出しを確かめられる形にする（D4）。PR 1・2 とは独立していて、どの順でも出せる。

## 対象

- package: `@repo/data-warehouse`・`@repo/storage`・`@repo/logger`
- app: api の middleware のテスト 2 ファイル（`LoggerFactory` を使っている）
- 設計: [2-design.md](../2-design.md) の「data-warehouse・storage」「logger」

## 処理の流れ

1. data-warehouse の index から `ClickHouseDataWarehouse`・`ClickHouseConfig`・`NoopDataWarehouse` を外す
2. storage の index から `S3Storage`・`LocalStorage` を外す
3. logger の `src/logger-factory.ts` を `src/logger.ts` に替える。`LoggerFactory` の class をやめ、package の中の関数（`LOGGER_TYPE` で実装を作る関数と、1 回だけ作って返す関数）にする。`logger` は Proxy をやめ、4 つのメソッドが呼ばれたときに実体を作ってそこに渡す object にする。最初に使った時点で作ること・`LOGGER_TYPE` の読み方（既定は pino、知らない値は winston）は変えない
4. logger の index を、`logger`・`ILogger`・`LogMetadata`・`logContext`・`LogContext` だけにする
5. api の `test/middleware/flush-events.test.ts`・`unhandled-exception-handler.test.ts` の `vi.spyOn(LoggerFactory.getLogger(), …)` を `vi.spyOn(logger, …)` に替える（どちらも `afterEach` で `vi.restoreAllMocks()` している）
6. 文書を直す（「変えるファイル」）

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/data-warehouse/src/index.ts` | 変更 | `createDataWarehouse`・`DataWarehouseConfig`・`DataWarehouse` だけ |
| `packages/storage/src/index.ts` | 変更 | `createStorage`・`StorageConfig`・`Storage` だけ |
| `packages/storage/README.md` | 変更 | 「全 app（api / worker / cron 等）で利用する」を、今はどの app も使っていないことに直す。設計の意図の実装の class 名を「local・S3 の実装」に、使い方の例を、app の `env.ts` で検証した値から config を作って `createStorage` を 1 回呼ぶ形に直す（無い env `STORAGE_TYPE` を使わない） |
| `packages/logger/src/logger-factory.ts` → `src/logger.ts` | 変更 | class をやめ、`logger` を委譲する object にする |
| `packages/logger/src/index.ts` | 変更 | 5 つだけを export する |
| `packages/logger/README.md` | 変更 | 「設計の意図」の `LoggerFactory`・Proxy の説明を、「1 つだけ作り、最初にメソッドを呼んだときに作る。テストが `vi.spyOn(logger, …)` で差し替えられるよう、Proxy ではなくメソッドを持つ object にしている」に直す。`LoggerFactory.reset()` の記述を消す |
| `apps/api/test/middleware/flush-events.test.ts`・`unhandled-exception-handler.test.ts` | 変更 | `logger` に spy を付ける |
| `apps/worker/CLAUDE.md` | 変更 | 「`NoopDataWarehouse` が DI され」を「何も書き込まない実装が DI され」に直す |

<details><summary>コード例</summary>

```ts
let instance: ILogger | undefined

const getLogger = (): ILogger => {
  instance ??= createLogger((process.env.LOGGER_TYPE || LOGGER_TYPE.PINO) as LoggerType)
  return instance
}

export const logger: ILogger = {
  debug: (message, metadata) => getLogger().debug(message, metadata),
  error: (message, error, metadata) => getLogger().error(message, error, metadata),
  info: (message, metadata) => getLogger().info(message, metadata),
  warn: (message, metadata) => getLogger().warn(message, metadata),
}
```

</details>

## 動作確認

- テスト
  - `pnpm --filter api test`: middleware の 2 ファイルが、`vi.spyOn(logger, "warn" / "error")` で今と同じ呼び出しを確かめて通る。spy を付けない状態で `logger.warn` を呼ぶと、`LOGGER_TYPE=silent`（vitest.setup.ts）の実装に渡る
  - `pnpm --filter worker test`・`pnpm --filter @repo/data-warehouse test`: 通る
  - `pnpm lint`・`pnpm build`: 通る。`grep -rn "LoggerFactory\|NoopDataWarehouse\|ClickHouseDataWarehouse\|S3Storage\|LocalStorage" apps/ packages/*/src/index.ts` が 0 件
- 手で確かめること
  - `pnpm --filter api dev` で起動のログが pino の形で出る。`LOGGER_TYPE=console` で起動すると console の形で出る
  - worker を `DATA_WAREHOUSE_TYPE=none` で起動してメモを作ると、`data warehouse is disabled, skipped insert` の debug のログが出る（pino は `NODE_ENV` が `production` 以外なら debug も出す）
