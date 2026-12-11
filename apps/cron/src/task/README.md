# タスクの一覧

cron のタスクの一覧。何をするかと、いつ実行されるかだけを書く。作業の決まりは [`apps/cron/CLAUDE.md`](../../CLAUDE.md) にある。

タスクを足す・スケジュールを変える・消すときは、同じ PR でこの表も直す。

## タスク

ローカルでは `pnpm --filter cron <起動の名前>` で 1 回だけ動かせる。

| 起動の名前 | 何をするか | いつ実行されるか |
| --- | --- | --- |
| `cleanup:old-memos` | `CLEANUP_MEMO_OLDER_THAN_DAYS`（既定 90）日より前のメモをまとめて消す | 毎日 4:00（dev・min・prd） |

## スケジュール

AWS では、EventBridge Scheduler が cron の ECS のタスクを起動する。スケジュールは環境ごとに 1 つで、起動するのはイメージの既定のコマンド（Dockerfile の `CMD`。今は `cleanup:old-memos`）だけ。

| 環境 | 式 | タイムゾーン | 日本時間で |
| --- | --- | --- | --- |
| dev | `cron(0 4 * * ? *)` | `Asia/Tokyo` | 毎日 4:00 |
| min | `cron(0 4 * * ? *)` | `Asia/Tokyo` | 毎日 4:00 |
| prd | `cron(0 4 * * ? *)` | `Asia/Tokyo` | 毎日 4:00 |

値は Terraform の変数（`cron_schedule_expression`・`cron_schedule_timezone`・`cron_schedule_state`）の既定値。`cron_schedule_state` を `DISABLED` にした環境では動かない。
