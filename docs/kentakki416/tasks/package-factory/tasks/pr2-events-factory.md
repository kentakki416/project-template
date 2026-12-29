# PR 2 — events: `createEventTracker` を足し、実装の class の export をやめる

## 何をするか

`@repo/events` に `createEventTracker` を足し、`QueueEventTracker`・`NoopEventTracker`・`FakeEventTracker` を export しないようにする。api は `EVENT_TRACKER_TYPE` に合わせた config を factory に渡すだけにする。PR 1 の `createJobQueue` で作った queue を受け取る。`FakeEventTracker` は api のテストの側に移す（D3）。

## 対象

- package: `@repo/events`
- app: api（`src/index.ts` の tracker を作るところ、`FakeEventTracker` を使うテスト 10 ファイル）
- 設計: [2-design.md の「events」](../2-design.md#events)

## 処理の流れ

1. `packages/events/src/create-event-tracker.ts` に `EventTrackerConfig`（`{ queue, type: "queue" }` か `{ type: "none" }`）と `createEventTracker` を置く。`queue` なら `QueueEventTracker`、`none` なら `NoopEventTracker` を作る
2. `packages/events/src/index.ts` から実装の class 3 つを外し、factory と config の型を足す
3. `packages/events/src/fake-tracker.ts` と `packages/events/test/fake-tracker.test.ts` を消す
4. `apps/api/test/fake-event-tracker.ts` を足す（消した `FakeEventTracker` と同じ中身で、`EventTracker` を `@repo/events` から import する）。`FakeEventTracker` を使うテスト 10 ファイルの import をここに替える
5. api の `src/index.ts` で、`EVENT_TRACKER_TYPE` が `queue` なら `createJobQueue` で作った queue を、`none` なら `{ type: "none" }` を `createEventTracker` に渡す（worker の `DATA_WAREHOUSE_TYPE` と同じ書き方）
6. 文書を直す（「変えるファイル」）

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/events/src/create-event-tracker.ts` | 新規 | `EventTrackerConfig` と `createEventTracker` |
| `packages/events/src/index.ts` | 変更 | `createEventTracker`・`EventTrackerConfig`・`EventTracker`・`TrackEventInput`・`EventSource` だけを export する |
| `packages/events/src/fake-tracker.ts` | 削除 | api のテストに移す |
| `packages/events/test/fake-tracker.test.ts` | 削除 | fake のテストは要らない（fake はテストの道具） |
| `apps/api/test/fake-event-tracker.ts` | 新規 | 送出を `inputs` に貯めるだけの `EventTracker` |
| `apps/api/test/controller/{auth/google,event/create,memo/create,memo/delete,memo/update}.test.ts` | 変更 | `FakeEventTracker` の import を `../../fake-event-tracker` に替える |
| `apps/api/test/service/{auth-service/authenticateWithGoogle,memo-service/createMemo,memo-service/deleteMemo,memo-service/trackEvent,memo-service/updateMemo}.test.ts` | 変更 | 同上 |
| `apps/api/src/index.ts` | 変更 | `createEventTracker` を呼ぶ。`QueueEventTracker`・`NoopEventTracker` の import を消す |
| `packages/events/README.md` | 変更 | 冒頭の実装の列挙と「役割」の「テスト用に `FakeEventTracker` を提供し」を、factory で作ることと、テストは送出を貯めるだけの fake を DI して確かめることに直す。「重複排除は eventId の採番場所で決まる」の `QueueEventTracker` は、実装の中の説明なので残す |
| `docs/tech-stack/bullmq.md` | 変更 | queue の一覧の「api（`@repo/events` の `QueueEventTracker`）」を「api（`@repo/events` の `EventTracker`）」に直す |

<details><summary>コード例</summary>

```ts
const eventTracker = createEventTracker(env.EVENT_TRACKER_TYPE === "queue"
  ? {
    queue: createJobQueue<TrackEventJobData>({ queueName: TRACK_EVENT_QUEUE_NAME, redis, type: "bullmq" }),
    type: "queue",
  }
  : { type: "none" })
```

</details>

## 動作確認

- テスト
  - `pnpm --filter @repo/events test`: `queue-tracker.test.ts`・`noop-tracker.test.ts` が通る
  - `pnpm --filter api test`: `FakeEventTracker` を使う 10 ファイルが、import を替えただけで通る
  - `pnpm lint`・`pnpm build`: 通る。`grep -rn "QueueEventTracker\|NoopEventTracker" apps/` が 0 件
- 手で確かめること
  - `EVENT_TRACKER_TYPE` を設定せずに（既定は `queue`）api と worker を起動し、メモを作ると、ClickHouse の `events` テーブルに `memo_created` の行が入る
  - `EVENT_TRACKER_TYPE=none` で api を起動してメモを作ると、Redis に `bull:track-event:*` のジョブが増えない（`redis-cli -p 6380 keys 'bull:track-event:*'` の件数が変わらない）
