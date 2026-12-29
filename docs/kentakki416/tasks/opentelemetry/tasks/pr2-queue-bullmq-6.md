# PR 2 — queue: BullMQ を 6 に上げる

## 何をするか

`@repo/queue` の BullMQ を 5 から 6 に上げる。PR 4 で入れる bullmq-otel の 2.x が `bullmq >=6` を求めるための前提。

## 対象

- [2-design.md の「依存を上げる」](../2-design.md#依存を上げる)
- キュー名: `track-event`（今あるキューはこれだけ）

## 処理の流れ

1. BullMQ 6 の changelog と移行の手引きを読み、このリポジトリが使っている API（`Queue` の `add` と `delay`・`jobId`、`Worker` の `concurrency`、`UnrecoverableError`、イベントの `error`・`failed`・`completed`）に変更が無いかを確かめる。v6 で消えた古い繰り返しジョブの API は使っていない（1-research.md で確認済み）
2. `packages/queue/package.json` の `bullmq` を 6 の最新に上げ、`pnpm install`
3. 型エラーとテストの失敗を直す
4. コメントの「BullMQ 5.x の要件」を、6 でも同じ要件かを確かめて直す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/queue/package.json` | 変更 | `bullmq` を 6 |
| `pnpm-lock.yaml` | 変更 | — |
| `packages/queue/src/bullmq-queue.ts` | 変更 | API の変更があれば合わせる。`maxRetriesPerRequest: null` の要件のコメント |

## 動作確認

- `packages/queue` のテスト（実 Redis）が通る
- ローカルでメモを作ると、ClickHouse の `events` テーブルに `memo_created` の行が入る
- 戻すときに備えて、v6 で積んだジョブを v5 の worker が処理できる: この PR の worker を止めた状態でこの PR の api から積み、main の worker を起動して、ClickHouse に入ることを確かめる。処理できなければ、戻すときの順番（api を先に戻す）を PR に書く
- v5 で積んだジョブを v6 の worker が処理できる: main の worker を止めた状態で api からジョブを積み（Redis の `bull:track-event:wait` に残っていることを確かめる）、この PR の worker を起動して、ClickHouse に入ることを確かめる
