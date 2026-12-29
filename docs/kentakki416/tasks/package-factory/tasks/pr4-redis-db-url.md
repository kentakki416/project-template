# PR 4 — redis・db: `url` を必須にし、package で env を読まない

## 何をするか

`createRedisClient`・`createDrizzleClient` の `url` を必須にし、package が `process.env` と既定の URL を読まないようにする。config の型を `RedisClientConfig`・`DrizzleClientConfig` に改名し、redis の `IoRedis` の export をやめる。接続先は、app は `src/env.ts`、db の CLI は新しく作る `migrate/env.ts` で検証して渡す（R2）。api・worker・cron はどれも `replicaUrl` を渡す（要件 14）。PR 1〜3 とは独立していて、どの順でも出せる。

## 対象

- package: `@repo/redis`・`@repo/db`（client と CLI）・`@repo/eslint-config`（db の import の許可リスト）
- app: api・worker・cron の `src/env.ts` と、DB・Redis の client を作るところ。api のテストの繋ぎ先
- 設計: [2-design.md](../2-design.md) の「redis・db」

## 処理の流れ

1. redis の `createRedisClient(config: RedisClientConfig)` の `url` を必須にし、`REDIS_URL`・既定の URL の読み取りと、引数の既定値（`= {}`）を消す。index から `IoRedis` を外し、`CreateRedisClientOptions` を `RedisClientConfig` に改名する
2. db の `createDrizzleClient(config: DrizzleClientConfig)` の `url` を必須にし、`replicaUrl` は渡されたときだけ使う（`DATABASE_REPLICA_URL` を読まない）。`src/connection-string.ts` を消す。`CreateDrizzleClientOptions` を `DrizzleClientConfig` に改名する
3. db の `migrate/env.ts` を足す。data-warehouse の CLI の `env.ts` と同じく Zod で検証し、失敗したら exit 1。`DATABASE_URL`（既定はローカルの docker compose の URL）・`DB_NAME`（任意）・`DRIZZLE_MIGRATIONS_DIR`（既定 `./drizzle/migrations`）・`NODE_ENV` を読み、`DATABASE_URL` の DB 名を `DB_NAME` で置き換えた接続先を export する（今の `buildConnectionString` と同じ置き換え方）。`zod` を db の dependencies に足す（data-warehouse と同じ `^3.25.76`）
4. db の CLI（`migrate/migrate.ts`・`drizzle/drizzle.config.ts`・`drizzle/seed.ts`・`drizzle/create-admin.ts`）は、`process.env` と `buildConnectionString` の代わりに `migrate/env.ts` の値を使う
5. app の `env.ts` を直す
   - api: `DATABASE_URL`・`REDIS_URL` を必須にする（`DATABASE_URL` の「未指定なら packages/db が…」のコメントを消す）。`DB_NAME` を消す
   - worker: `DATABASE_URL`・`REDIS_URL`（api と同じく `.url()` を付ける）を必須にし、任意の `DATABASE_REPLICA_URL` を足す。`superRefine` から `NODE_ENV !== "test"` の条件をすべて消し、`DATA_WAREHOUSE_TYPE` が `clickhouse` なら `DATA_WAREHOUSE_URL` が必須、だけを残す（D11）
   - cron: `DATABASE_URL` を必須にし、任意の `DATABASE_REPLICA_URL` を足す。`superRefine` を消す
6. api・worker・cron の client を作るところで、`url: env.DATABASE_URL`・`replicaUrl: env.DATABASE_REPLICA_URL`（api・worker は `url: env.REDIS_URL` も）を渡す
7. api のテストの繋ぎ先を直す（D6）
   - `test/vitest.setup.ts`: `DB_NAME` を書き換える代わりに、`DATABASE_URL`（無ければローカルの docker compose の URL）の DB 名を `project-template_test` に書き換える。`REDIS_URL` と同じく、URL として読めない値・`postgres:`/`postgresql:` 以外のスキーム・置き換わらなかった値は、値を含めずに throw する。`parseRedisUrl` は、エラーの文言を引数で受け取る `parseUrl` にして両方で使う。`DB_NAME` の行の上のコメントは、`DATABASE_URL` の書き換えの理由に直す
   - `test/controller/setup.ts`: api の `src/env.ts` の `DATABASE_URL`・`REDIS_URL` を factory に渡す。`replicaUrl` は渡さない
   - `test/controller/setup.test.ts`: `DB_NAME` を stub する代わりに、`process.env.DATABASE_URL` の DB 名を守りを確かめる DB の名前に替えた URL を stub する
   - `test/vitest.setup.test.ts`: `DB_NAME` のケースを、`DATABASE_URL` の書き換えのケースに替える
8. `packages/eslint-config/db-boundary.js` の許可リストの `CreateDrizzleClientOptions` を `DrizzleClientConfig` に直す
9. 文書を直す（「変えるファイル」）

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/redis/src/client.ts`・`src/index.ts` | 変更 | `url` 必須・env を読まない・`RedisClientConfig`・`IoRedis` を外す |
| `packages/redis/README.md` | 変更 | 使い方の例に `url: env.REDIS_URL` を足し、引数なしの `createRedisClient()` を消す |
| `packages/db/src/drizzle/client.ts`・`src/index.ts` | 変更 | `url` 必須・`replicaUrl` は渡されたときだけ・`DrizzleClientConfig` |
| `packages/db/src/connection-string.ts` | 削除 | 置き換えは `migrate/env.ts` に移す |
| `packages/db/migrate/env.ts` | 新規 | CLI の env の検証と、接続先 |
| `packages/db/migrate/migrate.ts`・`drizzle/drizzle.config.ts`・`drizzle/seed.ts`・`drizzle/create-admin.ts` | 変更 | `migrate/env.ts` の値を使う |
| `packages/db/package.json` | 変更 | dependencies に `zod` |
| `packages/db/README.md` | 変更 | ディレクトリの分け方の `src/` から「接続文字列の組み立て」を消し、`migrate/` に「CLI が読む env の検証」を足す。client の例に `url`・`replicaUrl` を足す |
| `packages/db/CLAUDE.md` | 変更 | 「`DB_NAME=…` を付けると…（client / drizzle-kit とも同じ規則）」を、db の CLI（migrate・drizzle-kit・seed・admin:create）が読む、に直す |
| `packages/eslint-config/db-boundary.js`・`README.md` | 変更 | 許可する名前を `DrizzleClientConfig` に |
| `apps/api/src/env.ts`・`src/index.ts` | 変更 | 必須にし、`DB_NAME` を消す。3 つの URL を渡す |
| `apps/api/test/vitest.setup.ts`・`vitest.setup.test.ts`・`controller/setup.ts`・`controller/setup.test.ts` | 変更 | 「処理の流れ」の 7 |
| `apps/api/CLAUDE.md` | 変更 | テストの節の「`test/vitest.setup.ts` は `DB_NAME` を `project-template_test` に」を「`DATABASE_URL` の DB 名を `project-template_test` に」に直す |
| `apps/worker/src/env.ts`・`src/index.ts` | 変更 | 必須にし、test の例外を消し、`DATABASE_REPLICA_URL` を足して渡す |
| `apps/worker/CLAUDE.md` | 変更 | env の表: `DATABASE_URL`・`REDIS_URL` を必須に、`DATA_WAREHOUSE_URL` を「`DATA_WAREHOUSE_TYPE === "clickhouse"` で必須」に、`DATABASE_REPLICA_URL`（任意。read を replica に振る）の行を足す |
| `apps/cron/src/env.ts`・`src/run-task.ts` | 変更 | 必須にし、`DATABASE_REPLICA_URL` を足して渡す |
| `apps/cron/CLAUDE.md` | 変更 | env の表: `DATABASE_URL` を必須に、`DATABASE_REPLICA_URL` の行を足す |
| `docs/tech-stack/drizzle.md` | 変更 | リードレプリカの「`replicaUrl`（または `DATABASE_REPLICA_URL`）を指定すると」を、app が env の `DATABASE_REPLICA_URL` を `replicaUrl` に渡す、に直す |
| `scripts/deploy/seed-secrets.sh` | 変更 | 「packages/redis の createRedisClient が process.env.REDIS_URL を見る」を「各 app の env.ts が REDIS_URL を読んで createRedisClient に渡す」に直す |

<details><summary>コード例</summary>

```ts
import { z } from "zod"

const envSchema = z.object({
  DATABASE_URL: z.string().url().default("postgresql://postgres:password@localhost:5433/project-template_dev"),
  DB_NAME: z.string().optional(),
  DRIZZLE_MIGRATIONS_DIR: z.string().default("./drizzle/migrations"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
})

const result = envSchema.safeParse(process.env)
if (!result.success) {
  console.error("Invalid environment variables:")
  console.error(JSON.stringify(result.error.format(), null, 2))
  process.exit(1)
}

export const env = result.data

export const databaseUrl = env.DB_NAME
  ? env.DATABASE_URL.replace(/\/[^/?]+(\?|$)/, `/${env.DB_NAME}$1`)
  : env.DATABASE_URL
```

```ts
const testDatabaseUrl = parseUrl(
  process.env.DATABASE_URL || "postgresql://postgres:password@localhost:5433/project-template_dev",
  INVALID_DATABASE_URL_MESSAGE,
)
testDatabaseUrl.pathname = `/${TEST_DATABASE_NAME}`
if (!["postgres:", "postgresql:"].includes(testDatabaseUrl.protocol) || testDatabaseUrl.pathname !== `/${TEST_DATABASE_NAME}`) {
  throw new Error(INVALID_DATABASE_URL_MESSAGE)
}
process.env.DATABASE_URL = testDatabaseUrl.toString()
```

</details>

## 動作確認

- テスト
  - `pnpm --filter api test`（`.env.local` の `DATABASE_URL` は `_dev` の DB）: migrate は `DB_NAME=project-template_test` で `_test` の DB に流れ、vitest は `DATABASE_URL` を `_test` に書き換えて繋ぐ。setup の守りのテストが、`_test` で終わらない DB で TRUNCATE を拒む
  - `vitest.setup.test.ts` に足すケース: `DATABASE_URL` が `_dev` の URL・クエリ付きの URL（`?sslmode=…` が残る）・未設定のとき `project-template_test` に置き換わる。スキームの無い値・`mysql://` は throw し、エラーに値が含まれない
  - `pnpm --filter worker test`・`pnpm --filter cron test`・`pnpm --filter @repo/queue test`・`pnpm --filter @repo/db test`: 通る
  - `pnpm lint`・`pnpm build`: 通る。`grep -rn "process.env" packages/redis/src packages/db/src` が 0 件
- 手で確かめること
  - `pnpm --filter api db:migrate`・`pnpm --filter api db:seed` が `.env.local` の DB に流れる。`DB_NAME=project-template_test pnpm --filter api db:migrate` は `_test` の DB に流れる。`pnpm --filter @repo/db admin:create --email a@example.com`（env を渡さない）は、CLI の既定のローカルの DB に流れる
  - `docker build -f packages/db/Dockerfile.migration .` が通り、コンテナに `DATABASE_URL` を渡して migrate が流れる
  - `DATABASE_URL` を外して api・worker・cron を起動すると、`env.ts` の検証で `DATABASE_URL` のエラーを出して exit 1 で止まる
  - `DATABASE_REPLICA_URL` に primary と同じ URL を入れて api を起動し、メモの一覧が取れる（replica の Pool で読める）
