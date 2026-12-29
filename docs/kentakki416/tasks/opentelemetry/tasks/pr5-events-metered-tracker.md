# PR 5 — events・api: 業務の数（`MeteredEventTracker`）と `user_logged_in`

## 何をするか

`@repo/events` に、ほかの `EventTracker` を包んで送出したイベントを名前ごとに数える `MeteredEventTracker` を足し、api の tracker を包む。あわせて、行動イベント `user_logged_in` を足し、一般ユーザーの Google ログインが成功したときに送出する。PR 3（`@repo/otel`）が前提。

## 対象

- [2-design.md の「業務の数」](../2-design.md#業務の数)（D2・D3 の回答 a）
- `POST /api/auth/google`（認証なし。パス・入出力は変えない）

## 処理の流れ

1. `packages/events` に `@opentelemetry/api` を足す
2. `packages/events/src/metered-tracker.ts` に `MeteredEventTracker` を書く
   1. constructor で中の tracker を受け取り、`metrics.getMeter("@repo/events")` からカウンタ `app.events.tracked` を作る（モジュールの読み込み時に作らない。SDK の起動より前に作ったメーターは何も記録しないため）
   2. `track` は中の tracker に渡してから、`event.name`・`event.source` の属性でカウンタを 1 増やす。`trackAll` は中の tracker に渡してから、1 件ごとに増やす。`flush` は中の tracker に渡す
   3. 数えるのは「送出しようとした数」。中の tracker が Queue に積むのに失敗しても数える（`track` が成否を返さないため）
3. `packages/events/src/index.ts` に足す（ファイル名順）
4. `domain/core/src/const/event.ts` の `EVENT_NAMES` に `user_logged_in` を足す。`CLIENT_REPORTABLE_EVENT_NAMES` には足さない（クライアントから送れないようにする）。`properties` は持たない
5. `apps/api/src/service/auth-service.ts` の `authenticateWithGoogle` に、`deps: { eventTracker: EventTracker }` を最後の引数として足す。トークンを保存した後（成功が確定した後）に、`await` せずに `user_logged_in` を送出する（`source: "api"`、`userId: user.id`、`properties: {}`）。dev-login（`loginAsDevUser`）と admin のログインは送出しない
6. `apps/api/src/controller/auth/google.ts` の `AuthGoogleController` の constructor に `EventTracker` を足し、service に渡す
7. `apps/api/src/index.ts` で、今の tracker（`QueueEventTracker` か `NoopEventTracker`）を `new MeteredEventTracker(...)` で包み、`AuthGoogleController` にも渡す
8. `packages/events/README.md` に `MeteredEventTracker` を足す。行動イベントの一覧を書いている文書があれば `user_logged_in` を足す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/events/package.json` | 変更 | `@opentelemetry/api` |
| `packages/events/src/metered-tracker.ts` | 新規 | `MeteredEventTracker` |
| `packages/events/src/index.ts` | 変更 | export |
| `packages/events/test/metered-tracker.test.ts` | 新規 | 下の「動作確認」 |
| `packages/events/README.md` | 変更 | — |
| `domain/core/src/const/event.ts` | 変更 | `user_logged_in` |
| `apps/api/src/service/auth-service.ts` | 変更 | 送出 |
| `apps/api/src/controller/auth/google.ts` | 変更 | `EventTracker` を受け取って渡す |
| `apps/api/src/index.ts` | 変更 | 包む。controller に渡す |
| `apps/api/test/service/auth-service/*`・`apps/api/test/controller/auth/*` | 変更 | 下の「動作確認」 |

## 動作確認

テスト

- `MeteredEventTracker`（meter provider と in-memory の metric exporter で、カウンタの値を読む）
  - 正常系: `track` を `memo_created` で 2 回、`memo_deleted` で 1 回呼ぶと、`event.name` ごとに 2・1 になり、`event.source` が入る。中の tracker（`FakeEventTracker`）にも 3 件届く
  - 正常系: `trackAll` で 3 件渡すと、中の tracker に 3 件届き、カウンタが 3 増える。空の配列では増えない（境界値）
  - 正常系: `flush` が中の tracker の `flush` を待つ
  - 異常系: meter provider を登録していないとき（SDK が起動していないとき）も、中の tracker に渡る
- `authenticateWithGoogle`（ユニット）
  - 正常系: 既存のユーザーのログインで、`user_logged_in` が `userId` 付きで 1 回送出される。新規のユーザーでも 1 回送出される
  - 異常系: Google の `getUserInfo` が throw したとき、`rejects.toThrow` し、送出されない。refresh token の保存が throw したときも送出されない
- `POST /api/auth/google`（インテグレーション）: 既存のテストに `FakeEventTracker` を渡して通す。成功したときに `user_logged_in` が 1 件記録される

手で確かめること（ローカル）

- web から Google でログインすると、ClickHouse の `events` テーブルに `event_name` カラムが `user_logged_in` の行が入る
- dev-login では入らない
- ClickStack のメトリクスに `app.events.tracked` が出て、`event.name` で分けて見られる
- `POST /api/events` に `user_logged_in` を送ると 400 になる（クライアントからは送れない）
