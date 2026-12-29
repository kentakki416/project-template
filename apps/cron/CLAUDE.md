# apps/cron

定期実行タスク。**タスクを 1 回実行して exit する run-once モデル**で、常駐しない。本番は EventBridge Schedule → ECS Scheduled Task / Kubernetes CronJob から起動する。

## タスクの一覧

タスクの一覧（起動の名前・何をするか・いつ実行されるか）は [`src/task/README.md`](src/task/README.md) にだけ書く。**タスクを足す・スケジュールを変える・消すときは、同じ PR でそこを直す。**

## Commands

```bash
pnpm dev               # tsx watch で起動
pnpm cleanup:old-memos # タスクを 1 回実行
pnpm test              # Vitest（DB client を mock するので DB 不要）
```

## レイヤード設計のルール

参考実装: `src/task/cleanup-old-memos.ts` / `src/service/memo/cleanup-old-memos.ts` / `src/repository/drizzle/memo-repository.ts`。

- **`task/<name>.ts`**: cron 1 本 = 1 ファイル。`runTask` で包み、受け取った DB client（Drizzle）で Repository を生成して service に DI するだけ。**閾値計算や件数集計などのドメインロジックを書かない**。サブディレクトリは切らない
- **`service/<domain>/`**: 処理の流れ。業務の判定そのもの（依存ゼロの規則）は `@repo/domain` に置き、service はそれを呼んで Repository や client とつなぐ。`export const` のアロー関数で書く（引数の受け取り方はルートの `CLAUDE.md` の「関数とコメント」）。**Repository class を service の中に書かない**
- **`repository/`**: interface は `repository/<name>.ts`、実装は `repository/drizzle/`。interface の引数・戻り値は、`@repo/domain` の型か、それから `Pick` / `Omit` で作った型にする。domain に無い項目だけの入力（更新の入力など）と素の値（id などの数値・文字列）は、その場で書いてよい。書き込み先が形を決めるもの（ClickHouse に入れる行など）は外部が決める形で、domain の型から作らずに書き込み先に合わせて書く（置き場所はルートの `CLAUDE.md` の「型の置き場所」）。Drizzle の型は実装クラスの内側に閉じる（`@repo/db` の直接の import は `@repo/eslint-config/db-boundary` が lint で止めるが、interface の戻り値を通した型の伝わりは止められないので、レビューで確かめる。限界は `packages/eslint-config/README.md`）
- **`lib/`**（任意）: 業務に依らない、env も DB も知らない小さな補助の純関数のみ。業務の判定と計算は `@repo/domain` に置く（ルートの `CLAUDE.md` の「置き場所の決め方」）
- **コメント**: 層の責務や DI の流れ、終了コードの扱いのような cron 全体の決まりはこの CLAUDE.md に書き、各ファイルのコメントで繰り返さない
- **`client/<service>/`**（任意）: 外部 API クライアント。env を直接 import せずコンストラクタ DI

Repository の interface は api / worker と意図的に分離する（api は CRUD、cron は batch 系と操作セットが違うため）。一方、業務が決める形の型は `@repo/domain` で共有する。

## 中断は失敗として扱う

run-once モデルなので、**処理の途中でシグナルを受けて終了した場合はタスクが未完了**を意味する。ここで exit 0 を返すとスケジューラが成功と誤認し、削除が途中で止まっても次回まで気付けない。

task は `src/run-task.ts` の `runTask(name, async ({ db }) => { ... })` で包む。DB client の生成・切断、シグナルの受信、終了コードは `runTask` が持つので、task 側には書かない。

| 結果 | 終了コード |
| --- | --- |
| 成功 | 0 |
| 失敗（task が throw、または DB の切断に失敗） | 1 |
| 中断（SIGTERM / SIGINT） | `128 + シグナル番号`（SIGTERM=143 / SIGINT=130） |

中断時は task の完了を待たずに終了する（実行中の DB クエリの完了だけ待ってから切断する）。**task / service の中でシグナルを見てループを break する処理は書かない**（JS は実行中の処理を外から止められず、チェックが回る前にプロセスが終わる）。代わりに、途中で止まっても次の実行で続きから拾い直せる処理にする。

## 環境変数

`src/env.ts` に Zod スキーマをインラインで定義し、import 時に `safeParse` → 失敗なら `process.exit(1)`。

| 変数 | 必須 | デフォルト | 説明 |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | - | DB の接続文字列 |
| `DATABASE_REPLICA_URL` | no | - | read replica の接続文字列。指定すると read を replica に振る |
| `CLEANUP_MEMO_OLDER_THAN_DAYS` | no | `90` | 削除対象とする経過日数 |
| `NODE_ENV` | no | `development` | `development` / `test` / `production` |
| `LOGGER_TYPE` | no | `pino` | `pino` / `winston` / `console` / `silent` |
| `LOG_LEVEL` | no | `info` | `debug` / `info` / `warn` / `error` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | no | - | OTLP の送り先。無ければ OTel の SDK を起動しない（`@repo/otel`） |
| `OTEL_SDK_DISABLED` | no | `false` | `true` なら endpoint があっても OTel の SDK を起動しない |
| `TELEMETRY_LOG_LEVEL` | no | `warn` | OTLP で送るログの最低のレベル。stdout に出すログと、SDK 自身のログ（`OTEL_LOG_LEVEL`）には効かない |
| `SERVICE_VERSION` | no | - | OTel の `service.version` に入れる値。デプロイしたイメージには deploy の workflow がイメージのタグを入れ、ローカルでは無い |

## テスト戦略

- **Repository / Service の unit test のみ**。DB client は `vi.fn()` で mock するので DB 不要
- 統合テストは無い（task はエントリポイントから直接 service を呼ぶフラットな構造のため）
- テストケースは `describe` を「正常系」「異常系」で分類する（`apps/api` と同じ）
