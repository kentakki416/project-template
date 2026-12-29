# packages/db

DB のテーブル定義・マイグレーション・seed を変えるときの決まりと手順。Drizzle を使う理由は [`docs/tech-stack/drizzle.md`](../../docs/tech-stack/drizzle.md)、マイグレーションの分け方と client の作り方は [`README.md`](./README.md)。

## コマンド

`packages/db` で実行する。`apps/api` からは `pnpm --filter api db:migrate` のように実行すると `.env.local` を読み込んでから委譲する。

| コマンド | 実体 | 用途 |
| --- | --- | --- |
| `db:generate` | `drizzle-kit generate` + 後処理 | スキーマの差分からマイグレーション SQL を作る（DB 接続は不要）。`CREATE INDEX CONCURRENTLY` は `online.sql` に移す |
| `db:migrate` | `migration.sql`（`drizzle-kit migrate`）と `online.sql` を、フォルダの順に適用 | 未適用のマイグレーションを適用する。ローカル / CI / 本番の migration イメージで共通 |
| `db:push` | `drizzle-kit push` | マイグレーションを作らずにスキーマを DB へ直接反映する（ローカルでの試行錯誤用） |
| `db:seed` | `tsx drizzle/seed.ts` | 開発用ユーザー（alice / bob）を投入する。何度流してもよい |
| `db:studio` | `drizzle-kit studio` | Drizzle Studio を起動する。画面は `https://local.drizzle.studio` から読み込まれるが、DB への接続はローカルのまま |
| `admin:create` | `tsx drizzle/create-admin.ts` | admin のサインインを許す email を `admins` テーブルに足す（`--email <email>`）。登録済みなら何もしない。dev / min / prd は GitHub Actions の「Admin Create」で流す |

db のコマンド（`db:migrate`・`db:push`・`db:seed`・`db:studio`・`admin:create`）は、`DATABASE_URL`（無ければローカルの docker compose の DB）に繋ぐ。`DB_NAME=project-template_test` を付けると、接続先の DB 名だけをテスト用に差し替えられる。

## テーブルを変える

テーブルを変えるときは、スキーマを変えてマイグレーションを作り、適用する。

1. `src/drizzle/schema/` のテーブル定義を変える
2. `pnpm --filter api db:generate --name=<変更の名前>` でマイグレーションを作る
3. `drizzle/migrations/<日時>_<名前>/`配下に以下のファイルが生成される
    - `migration.sql`
    - `online.sql` ※ .concurrently()をつけたindexの差分がある時だけ生成される
    - `snapshot.json`
4. `pnpm --filter api db:migrate` でローカルの DB に適用する
5. スキーマとマイグレーションのフォルダを一緒にコミットする（dev / min / prd には deploy の migrate ジョブが適用する）

### `db:generate` が生成するファイル

| ファイル | 流し方 | 中身 |
| --- | --- | --- |
| `migration.sql` | 未適用分をまとめて 1 トランザクション（`online.sql` を持つフォルダがあれば、そこで区切る）。途中で失敗すると、そのトランザクションの分はロールバックされる | テーブル・カラム・制約の変更 |
| `online.sql`（ある場合だけ） | 同じフォルダの `migration.sql` の適用後に、トランザクションの外で 1 文ずつ | `CREATE INDEX CONCURRENTLY`（書き込みを止めずに index を作る） |
| `snapshot.json` | 流さない | その時点のスキーマ。drizzle-kit が次の差分を出すのに使う |

`db:migrate` は、フォルダの名前順に両方を流す。ローカル・テスト・CI・本番で同じコマンドを使う。`drizzle-kit migrate` を直接実行すると `online.sql` が飛ばされるので、必ず `db:migrate` を使う。
