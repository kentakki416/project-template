# PR 5 — api: `user_logged_in` の送出

## 何をするか

行動イベント `user_logged_in` を足し、一般ユーザーの Google ログインが成功したときに送出する。業務の数は OTel のメトリクスにせず、ClickHouse の行動イベントを集計して見る（D2 の回答 d）。前提の PR は無い。

## 対象

- [2-design.md の「業務の数」](../2-design.md#業務の数)（D2 の回答 d・D3 の回答 a）
- `POST /api/auth/google`（認証なし。パス・入出力は変えない）

## 処理の流れ

1. `domain/core/src/const/event.ts` の `EVENT_NAMES` に `user_logged_in` を足す。`CLIENT_REPORTABLE_EVENT_NAMES` には足さない（クライアントから送れないようにする）。`properties` は持たない
2. `apps/api/src/service/auth-service.ts` の `authenticateWithGoogle` に、`deps: { eventTracker: EventTracker }` を最後の引数として足す。トークンを保存した後（成功が確定した後）に、`await` せずに `user_logged_in` を送出する（`source: "api"`、`userId: user.id`、`properties: {}`）。dev-login（`loginAsDevUser`）と admin のログインは送出しない
3. `apps/api/src/controller/auth/google.ts` の `AuthGoogleController` の constructor に `EventTracker` を足し、service に渡す
4. `apps/api/src/index.ts` で、今の tracker（`QueueEventTracker` か `NoopEventTracker`）を controller を作る前に作り、`AuthGoogleController` にも渡す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `domain/core/src/const/event.ts` | 変更 | `user_logged_in` |
| `apps/api/src/service/auth-service.ts` | 変更 | 送出 |
| `apps/api/src/controller/auth/google.ts` | 変更 | `EventTracker` を受け取って渡す |
| `apps/api/src/index.ts` | 変更 | tracker を controller に渡す |
| `apps/api/test/service/auth-service/*`・`apps/api/test/controller/auth/*`・`apps/api/test/controller/event/*` | 変更 | 下の「動作確認」 |

## 動作確認

テスト

- `authenticateWithGoogle`（ユニット）
  - 正常系: 既存のユーザーのログインで、`user_logged_in` が `userId` 付きで 1 回送出される。新規のユーザーでも 1 回送出される
  - 異常系: Google の `getUserInfo` が throw したとき、`rejects.toThrow` し、送出されない。refresh token の保存が throw したときも送出されない
- `POST /api/auth/google`（インテグレーション）: 既存のテストに `FakeEventTracker` を渡して通す。成功したときに `user_logged_in` が 1 件記録され、失敗したときは記録されない
- `POST /api/events`: `user_logged_in` を送ると 400 になる

手で確かめること（ローカル）

- web から Google でログインすると、ClickHouse の `events` テーブルに `event_name` カラムが `user_logged_in` の行が入る
- dev-login では入らない
- `POST /api/events` に `user_logged_in` を送ると 400 になる（クライアントからは送れない）
