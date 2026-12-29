# 機能仕様クイックリファレンス

このプロジェクトで実装されている / 設計中の機能の一覧です。各機能の詳細は `./{feature}/README.md` を参照してください。

このファイルは `design-feature` skill で新機能を設計するたびに更新されます。

## 目次

- [機能一覧](#機能一覧)
- [ステータスの定義](#ステータスの定義)
- [運用ルール](#運用ルール)

## 機能一覧

| 機能名 | ステータス | 概要 | リンク |
|---|---|---|---|
| user-behavior-events | 設計中 | ユーザー行動を時系列イベントとして ClickHouse に蓄積する。DB に痕跡が残らない操作（削除・閲覧・離脱）を優先して記録し、運用ログとは別系統にする | [./user-behavior-events/README.md](./user-behavior-events/README.md) |
| minimal-deploy | 実装中 | アイドル時の固定費をほぼゼロにした本番構成（Lambda + API Gateway + PlanetScale + Upstash、月 ~$7。worker は必要なときだけ Fargate Spot で作る）。実装は env で切り替え、同じアプリ・同じイメージを minimal と prd（ECS）の両方にデプロイできるようにする | [./minimal-deploy/README.md](./minimal-deploy/README.md) |
| clickhouse-migration | 設計中 | ClickHouse のテーブル・view を版管理して local / dev / min / prd に適用する migration コマンドを用意し、deploy に組み込む。ClickHouse と CDC（Postgres → ClickHouse）を作るかを環境ごとに Terraform のフラグ（`enable_data_warehouse` / `enable_cdc`）で選ぶ | [./clickhouse-migration/README.md](./clickhouse-migration/README.md) |
| admin-template | 設計中 | `apps/admin` を実プロジェクトでそのまま使えるテンプレートにする。TailAdmin のデモを `/demo` に分け、admin 専用の認証（`admins` テーブル・Google OAuth・専用の JWT の鍵）、API に繋いだユーザー管理（検索・絞り込み・ページング・詳細）、データを外から渡すヘッダー、Tooltip を揃える | [./admin-template/README.md](./admin-template/README.md) |
| nonblocking-migration | 実装中 | 行数の多いテーブルへの変更を、書き込みを止めずに本番へ適用する。index の作成（`.concurrently()` を付けると `online.sql` に分かれ、`db:migrate` がトランザクションの外で流す）まで実装済み（PR #136）。制約の検査・`lock_timeout`・CI での検出・バックフィルの仕組みは、行数の多いテーブルができるまで保留 | [./nonblocking-migration/README.md](./nonblocking-migration/README.md) |
| cloudflare-frontend | 設計中 | フロントエンド（web・admin）のデプロイ先を Vercel から Cloudflare Workers（OpenNext）に移し、費用を「月 $20 × デプロイできるメンバーの人数」から月 $5 にする。Workers に独自ドメインを付けるため、DNS も Route 53 から Cloudflare に移す（登録は Route 53 Domains のまま）。DNS の持ち方・admin の扱い・デプロイ方法が回答待ち | [./cloudflare-frontend/README.md](./cloudflare-frontend/README.md) |
| opentelemetry | 設計中 | api・worker・cron を OpenTelemetry で計装し、トレース・メトリクス・ログを OTLP で送れるようにする。送り先（ClickStack・Datadog・New Relic など）を替えてもアプリを変えずに済ませ、api のリクエストから worker のジョブまでを 1 本のトレースでたどれるようにする。ローカルは ClickStack で見る。行動イベント（`@repo/events`）とは別系統。web・admin と min の Lambda は対象外。D1〜D10 は回答済み。PR 6 つのチケットを書いた（`opentelemetry/tasks/`）。実装に入る OK 待ち | [./opentelemetry/2-design.md](./opentelemetry/2-design.md) |
| dev-login | 完了 | 開発環境専用ログイン。Google OAuth を介さず seed 済み dev ユーザー（alice/bob）として 1 クリックでログインできる | [./dev-login/README.md](./dev-login/README.md) |

## ステータスの定義

- **設計中**: `docs/kentakki416/tasks/{feature}/README.md` および `tasks/step*.md` を作成中。実装には未着手
- **実装中**: 設計が完了し、コードを実装中。一部の step が完了している場合もこのステータス
- **完了**: 全 step が実装され、テストが通っている

## 運用ルール

- 新機能を作るときは `design-feature` skill を使い、このファイルにエントリを必ず追加する
- ステータスが変わったらこのファイルも更新する
- 不要になった機能は削除し、過去の経緯を `docs/kentakki416/tasks/{feature}/README.md` に記録してから機能ディレクトリ自体をアーカイブ（必要に応じて）
