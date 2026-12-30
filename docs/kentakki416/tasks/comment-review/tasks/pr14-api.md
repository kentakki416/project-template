# PR 14 — api のコメントを見直す

## 何をするか

`apps/api`（`src/`・`test/`・`scripts/`）のコメントを見直す。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `apps/api` の TS・JS のファイル（テストと設定ファイルを含む）
- コメント: `/** */` 218 か所（78 ファイル）。うち書式を変えるもの 63 か所、長いもの（3 行以上・段落・太字）16 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- `src/env.ts` の `SERVICE_VERSION`・`TELEMETRY_LOG_LEVEL` の説明は、cron・worker の `env.ts` にも同じ文がある。それぞれの app に残し、文を揃える（D2）。cron・worker の PR が先に merge されていたら、その文に合わせる
- 一般ユーザーと admin の dev-login の Controller にある同じ理由（production では 404 を返す）は、それぞれの Controller の分岐の直前にあるので、両方に残してよい。短くするなら 2 つを同じ文にする
- interface を実装したメソッド（repository の実装・`GoogleOAuthClient.getUserInfo`）には説明を足さない
- `test/fake-event-tracker.ts` の「待つ送出が無いので、すぐに終わる」は、events の `NoopEventTracker` と同じ文だが、別の package なので、ここで要るかだけを決める
- テストは DB を使う。動かす前に、ローカルの Postgres・Redis の接続先を確かめる（`.env.local` のポートが、ほかのプロジェクトの Docker と重なることがある）

## 処理の流れ

1. `git fetch origin main` して、`origin/main` から作業ブランチを切る
2. 「変えるファイル」のファイルを開き、コメントを上から 1 つずつ読む。`coding-style` skill の「関数の説明コメント」と「コメントの判定」の表で、残す・消す・短くする・対象の行の直前に移すを決める（よくある形の扱いは 2-design.md の「中身の直し方」）
   - 名前を変えれば要らなくなるコメントは、ファイルの中だけで使う名前なら、名前を変えてコメントを消す。export している名前なら、コメントで残す
   - ライブラリ・OS・ブラウザの挙動を書いたコメントは、`node_modules` の実装か公式の文書で確かめてから残す。確かめられなければ消す
   - コメントとコードが合っていなければ、コメントを直す。コードの方が誤っていそうなら、コードは直さずに issue を作り、PR 本文に issue の番号を書く
3. 残すコメントの書式を直す。宣言の説明と、関数の中で宣言する名前付きの関数の説明は、`/** */` の複数行形式のまま。関数の中の文・式の直前と、関数の外で宣言でない場所は `//` にする（2 行なら各行を `//` で始める）
4. 説明の無い名前付きの関数があれば、何をするか・何を返すかを 1〜2 文で足す。interface を実装したメソッドと constructor には足さない
5. `pnpm lint:fix` を実行する
6. 確かめるスクリプト（下の「動作確認」）を動かす。何か出たら、その行の書式を直してもう一度動かす
7. `pnpm --filter api lint`・`pnpm --filter api build`・`pnpm --filter api test` を動かす。落ちたら、閉じていない `/**` などの壊れたコメントか、変えた名前の直し漏れを直す
8. `coding-style` skill で差分を見直し、create-pr skill で PR を出す。名前を変えたときは、変えた名前を PR 本文に並べる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `apps/api/scripts/issue-test-token.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/api/src/client/google-oauth.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/const/index.ts` | 変更 | 関数の外の宣言でない場所の 2 か所を `//` に |
| `apps/api/src/controller/admin/auth/dev-login.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/controller/auth/dev-login.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/controller/event/create.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/controller/health/readiness.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/env.ts` | 変更 | 関数の外の宣言でない場所の 1 か所を `//` に |
| `apps/api/src/index.ts` | 変更 | 関数の中の 2 か所を `//` に。関数の外の宣言でない場所の 6 か所を `//` に。長いコメント 2 か所を 1〜2 文に |
| `apps/api/src/lib/admin-jwt.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/lib/is-path-under-prefix.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/api/src/lib/jwt.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に |
| `apps/api/src/lib/parse-schema.ts` | 変更 | 長いコメント 2 か所を 1〜2 文に（段落 2） |
| `apps/api/src/middleware/admin-auth.ts` | 変更 | 関数の中の 3 か所を `//` に |
| `apps/api/src/middleware/auth.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 2 か所を 1〜2 文に |
| `apps/api/src/middleware/flush-events.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/middleware/rate-limit.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/api/src/middleware/request-logger.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/api/src/middleware/unhandled-exception-handler.ts` | 変更 | 関数の中の 3 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/api/src/repository/drizzle/transaction-runner.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/repository/drizzle/user-repository.ts` | 変更 | 関数の中の 3 か所を `//` に |
| `apps/api/src/repository/transaction.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（太字 1） |
| `apps/api/src/routes/admin-router.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/api/src/service/admin-auth-service.ts` | 変更 | 関数の中の 3 か所を `//` に |
| `apps/api/src/service/admin-service.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/src/service/auth-service.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/api/src/service/memo-service.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/api/test/controller/admin/auth/logout.test.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/test/controller/event/create.test.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/test/controller/setup.test.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/api/test/controller/setup.ts` | 変更 | 関数の中の 3 か所を `//` に |
| `apps/api/test/fake-event-tracker.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/test/repository/memo-repository.test.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/api/test/service/admin-auth-service/authenticateAdminWithGoogle.test.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/api/test/service/memo-service/trackEvent.test.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1・太字 1） |
| `apps/api/test/vitest.setup.test.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/api/test/vitest.setup.ts` | 変更 | 関数の中の 2 か所を `//` に。関数の外の宣言でない場所の 4 か所を `//` に |
| そのほかの 41 ファイル | 変更（要るときだけ） | 書式はそのまま。読んで、消す・短くするものだけ直す |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'apps/api/*' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main では 63 行出る）
- `pnpm --filter api lint`・`pnpm --filter api build`・`pnpm --filter api test` が通る。テストの数は main と同じ
- `git diff origin/main -- apps/api | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
