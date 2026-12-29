# 調査 — コメントをプロジェクト全体で見直す

- チケット: https://github.com/kentakki416/project-template/issues/163
- 確かめたリビジョン: project-template `origin/main`（`15654023`、2026-12-30。#167・#171・#172 の merge の後）

## 要件

1. ルートの `CLAUDE.md` の「関数とコメント」から、説明コメントの決まりと「ブロックコメントは `/** */`（`//` は使わない）」を消す
2. `domain/api-schema/CLAUDE.md` の「コメントルール」と、`apps/cron/CLAUDE.md` の「コメント」を消す
3. コメントの書き方の決まりは `coding-style` skill にだけ置き、`CLAUDE.md` と二重にしない
4. 宣言（関数・クラス・メソッド・型とそのプロパティ・定数）の説明は JSDoc（`/** */`）で書く
5. 関数の中（文・`if`・式の直前）のコメントは `//` で書く。2 行以上になるときは、各行を `//` で始める
6. コメントは 1〜2 文で要点だけを書く。ふだん使う言葉で書き、「終局」「1 オリジン」のような言葉・太字・段落を使わない
7. 関数の説明には、何をするか・何を返すかだけを書く。理由は対象の行の直前に書き、同じ理由を 2 か所に書かない
8. コードを読めば分かることは書かない
9. apps（api・worker・cron・web・admin・mobile）・packages・domain のすべてのコメントを読み、要らないものは消し、長いものは短くする。関数の中の `/** */` は `//` にする
10. app・package ごとに PR を分ける
11. queue の `isTerminalJobFailure` の説明と中のコメント、`worker.on("failed", …)` の直前のコメント、`startBullMQWorker` の説明の「終局」を、issue の例のように直す。「終局」を使っている `packages/queue/test/is-terminal-job-failure.test.ts` のテスト名と `docs/tech-stack/bullmq.md` も直す
12. lint のルールは足さない
13. 関数の中で宣言する名前付き関数の説明は `/** */` のままにする。完了条件の「関数の中に `/** */` が無い」は、関数の中の文・式の直前に `/** */` が無いことを指す（R1 の回答）
14. 宣言でも関数の中でもないところ（ファイルの直下の文・配列の要素・設定の引数）のコメントも `//` にする（R2 の回答）
15. api-schema のエンドポイントの区切りは `// GET /api/memo - メモ一覧取得` の 1 行にし、`===` の行を消す（R3 の回答）
16. issue を書いた後に merge された PR（#167・#171・#172）で足されたコメントも対象にする（2026-12-30 の依頼）

<details><summary>元の文</summary>

ユーザーの依頼: 「おっけい次にissueの163を対応して」

調査の後の依頼（2026-12-30）: 「新しくPRがいくつかmergeされたのでそれも対象にして」

issue #163「コメントをプロジェクト全体で見直す（短く、ふだん使う言葉で書き、関数の中のコメントを // にする）」の本文:

> ## 背景
>
> コメントの中には、長くて何を言いたいのかが読み取りにくいものが多い。
>
> - 例: `packages/queue/src/bullmq/queue.ts` の `isTerminalJobFailure` の説明コメントは 3 段落あり、理由まで書いている。同じ理由を関数の中のコメントにも書いていて、「終局」「1 オリジン」のような、ふだん使わない言葉と太字で説明している
> - 同じファイルの `worker.on("failed", …)` の直前のコメントも 3 文あり、「前者」「後者」を読み替えないと意味が取れない
>
> コメントの書き方の決まりは `coding-style` skill にまとめる。今はリポジトリの `CLAUDE.md` にも決まりがあり（コメントは `/** */` だけで書き、`//` を使わない、など）、skill と二重になっている。そのため関数の中のコメントも `/** */` で、1 行の内容でも 3 行になっている。
>
> ## 揃える形（`coding-style` skill の決まり）
>
> | 書く場所 | 書式 |
> | --- | --- |
> | 宣言（関数・クラス・メソッド・型とそのプロパティ・定数）の説明 | JSDoc（`/** */`） |
> | 関数の中（文・`if`・式の直前） | `//`。2 行以上になるときは、各行を `//` で始める |
>
> - 1〜2 文で要点だけを書く。ふだん使う言葉で書き、「終局」「1 オリジン」のような言葉・太字・段落を使わない
> - 関数の説明には、何をするか・何を返すかだけを書く。理由は対象の行の直前に書き、同じ理由を 2 か所に書かない
> - コードを読めば分かることは書かない
>
> ## やること
>
> 1. `CLAUDE.md` からコメントの決まりを消す
>    - ルートの `CLAUDE.md` の「関数とコメント」の、説明コメントの決まりと「ブロックコメントは `/** */`（`//` は使わない）」
>    - `domain/api-schema/CLAUDE.md` の「コメントルール」
>    - `apps/cron/CLAUDE.md` の「コメント」
> 2. すべてのコメントを読み、要らないコメントは消し、短くできるものは短くする。関数の中の `/** */` は `//` にする。app・package ごとに PR を分ける。対象は apps（api・worker・cron・web・admin・mobile）、packages、domain のすべて（`/** */` のコメントだけで 1,214 か所ある）
> 3. queue は、たとえば次のように直す
>
>    ```ts
>    /**
>     * 失敗したジョブが、もうリトライされないかを返す。試行回数を使い切ったか、UnrecoverableError で失敗したときに true
>     */
>    const isTerminalJobFailure = (params: { attemptsMade: number, error: Error, maxAttempts: number }): boolean =>
>      // failed イベントの attemptsMade は、失敗した回を数えた後の値
>      params.attemptsMade >= params.maxAttempts
>      // UnrecoverableError は、試行回数が残っていてもリトライされない
>      || params.error instanceof UnrecoverableError
>    ```
>
>    - `worker.on("failed", …)` の直前のコメントは、「まだリトライされる失敗は warn、もうリトライされない失敗だけを error にして、アラートの対象を絞る」のような 1〜2 文にする
>    - `startBullMQWorker` の説明コメントの「終局は error」も、「もうリトライされない失敗は error」のように直す
>    - 「終局」という言葉は、`packages/queue/test/is-terminal-job-failure.test.ts` のテスト名と `docs/tech-stack/bullmq.md` でも使っているので、合わせて直す
>
> lint のルールは足さない。
>
> ## 完了条件
>
> - `CLAUDE.md` にコメントの決まりが無い
> - 関数の中に `/** */` のコメントが無い
> - 要らないコメント・長いコメント・ふだん使わない言葉のコメント・同じ理由の重複が無い

</details>

## 今の実装

### 範囲

- 文書: ルートの `CLAUDE.md`、`domain/api-schema/CLAUDE.md`、`apps/cron/CLAUDE.md`、`docs/tech-stack/bullmq.md`
- コード: apps・packages・domain の TS・JS のファイル 569 個（テスト・設定ファイル〈`eslint.config.js`・`vitest.config.ts`・`metro.config.js` など〉を含む）
- issue の対象の外: `infra/terraform`・`scripts/` のコメント、`docs/` の文書（`docs/tech-stack/bullmq.md` を除く）

### 挙動 — コメントの決まりがあるところ

| 場所 | 決まり | 出典 |
|---|---|---|
| ルートの `CLAUDE.md` の「関数とコメント」 | 関数には、何のための関数か・何をするかの説明コメントを付ける。理由と経緯は説明に書かない。ほかのコメントに何を書くかは `coding-style` skill | C1 |
| 同上 | ブロックコメントは `/** */` で書き、`//` は使わない。1 行の内容でも複数行形式で書く | C1 |
| `domain/api-schema/CLAUDE.md` の「コメントルール」 | エンドポイントの区切りは、ルートの「`//` を使わない」の例外として `// ===` で書く。スキーマの説明は、名前と同じ内容でも `/** */` で付ける | C2 |
| `apps/cron/CLAUDE.md` の「コメント」 | cron 全体の決まり（層の責務・DI の流れ・終了コード）は `CLAUDE.md` に書き、各ファイルのコメントで繰り返さない | C3 |
| `coding-style` skill（ユーザーの skill。リポジトリには無い） | 書式の表（宣言の説明は JSDoc、関数の中は `//`）・関数の説明に書くこと・コメントの判定の表を持つ。`CLAUDE.md` に書式の決まりが無ければ skill の書式に従う。JSDoc を 1 行の内容でも複数行形式で書くかは、既存の JSDoc に合わせる | C4 |
| lint | コメントの書式を見るルールは無い | C5 |

- `apps/cron/CLAUDE.md` は、service の引数の受け取り方の参照先として、ルートの `CLAUDE.md` の「関数とコメント」を節の名前で指している（C3）
- `coding-style` skill は、宣言を JSDoc にする理由を「エディタが補完とホバーで見せるため」、関数の中を `//` にする理由を「関数の中のコメントはどこにも表示されないため」と書いている（C4）
- admin の TailAdmin のデモ（`src/components/demo/` など）は、実プロジェクトでは消す前提で、消す手順が `apps/admin/CLAUDE.md` にある（C6）

<details><summary>コード・ドキュメント（6 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C1 | `CLAUDE.md:177`（「関数とコメント」の 183・184 行目） | 説明コメントの決まりと、`/** */` だけで書く決まり |
| C2 | `domain/api-schema/CLAUDE.md:23` | 「コメントルール」。`// ===` の区切りと、スキーマの説明の書き方 |
| C3 | `apps/cron/CLAUDE.md:22`・`apps/cron/CLAUDE.md:25` | 22 行目が「関数とコメント」を指し、25 行目が「コメント」の決まり |
| C4 | `~/.claude*/skills/coding-style/SKILL.md` の「コメントの書式」「関数の説明コメント」「コメントの判定」 | 書式の表と判定の表 |
| C5 | `packages/eslint-config/common-rules.js:51` | 使っている `@stylistic` のルールは indent・quotes・semi などで、コメントのルールは無い |
| C6 | `apps/admin/CLAUDE.md` の「土台とデモ」「デモを消す手順」 | デモの置き場所と消す手順 |

</details>

### 挙動 — コメントの量と置き場所

TypeScript 5.9.3 の構文木で、`/** */` のコメントを 1 つずつ、関数の本体の中にあるか・何の直前にあるかで分けて数えた。数えたスクリプトは [2-design.md](2-design.md) の「テスト」に置く。`/** */` は 1,248 か所（issue を書いた後に merge された #167・#171・#172 の分を含む）。

| app・package | `/** */` 関数の外（うち宣言でない場所） | `/** */` 関数の中（うち名前付きの関数の説明） | `//` | 中身が 3 行以上 | うちテストのファイル |
|---|---|---|---|---|---|
| `apps/api` | 168（13） | 50（0） | 0 | 16 | 53 |
| `apps/worker` | 25（1） | 6（1） | 0 | 2 | 5 |
| `apps/cron` | 10（1） | 6（2） | 0 | 1 | 1 |
| `apps/web` | 77（3） | 29（1） | 0 | 11 | 0 |
| `apps/admin`（デモのほか） | 198（2） | 83（36） | 0 | 16 | 0 |
| `apps/admin`（デモ） | 86（0） | 35（27） | 0 | 0 | 0 |
| `apps/mobile` | 42（3） | 18（11） | 0 | 5 | 0 |
| `domain/core` | 8（0） | 0（0） | 0 | 1 | 0 |
| `domain/api-schema` | 38（0） | 0（0） | 72 | 6 | 0 |
| `packages/data-warehouse` | 49（2） | 24（1） | 0 | 11 | 7 |
| `packages/db` | 61（3） | 18（0） | 0 | 7 | 11 |
| `packages/errors` | 13（0） | 0（0） | 0 | 0 | 0 |
| `packages/eslint-config` | 18（2） | 5（1） | 0 | 8 | 0 |
| `packages/events` | 17（0） | 6（0） | 0 | 2 | 5 |
| `packages/logger` | 43（0） | 16（2） | 0 | 3 | 3 |
| `packages/otel` | 18（1） | 9（0） | 0 | 1 | 7 |
| `packages/queue` | 36（1） | 17（2） | 0 | 10 | 17 |
| `packages/redis` | 2（0） | 0（0） | 0 | 0 | 0 |
| `packages/storage` | 13（0） | 4（0） | 0 | 2 | 0 |
| 計 | 922（32） | 326（84） | 72 | 102 | 109 |

ほかに、`/* eslint-disable no-console */` が 5 か所ある（db のコマンド 4 つと logger の console の実装）。

**関数の中の `/** */`（326 か所）の内訳**

| 直後にあるもの | 数 |
|---|---|
| 名前付きの関数の宣言（`const handleClick = () => …`・`useCallback(…)` に入れた関数・`function closeDropdown() {}`） | 84（admin 63〈うちデモ 27〉・mobile 11・cron 2・logger 2・queue 2・ほか 4） |
| 変数の宣言 | 56 |
| 式の文（関数の呼び出し・代入） | 52 |
| `if` | 49 |
| オブジェクトのプロパティ（`return { … }` の中など） | 39 |
| 空の関数の本体の中（noop の実装の「何もしない理由」など）と JSX の中 | 14 |
| `return` | 13 |
| そのほか（`try`・`for`・`while`・`throw`・式の途中） | 19 |

- JSX の中の `{/** … */}` は 4 か所で、どれも admin（うち 1 か所は関数の外の、表の列の定義の中）

**関数の外の `/** */`（922 か所）の内訳**

- 宣言の説明が 890 か所（定数・変数 425、関数 190、メソッド 77、オブジェクトのプロパティ 61〈env のスキーマ・設定のオブジェクト〉、型のプロパティ 50、メソッドの型 38、型 24、class 9、constructor 8、interface 7 など）
- 宣言でない場所が 32 か所
  - ファイルの直下の文 17 か所（`apps/api/src/index.ts` の `app.use(…)`・`process.on(…)` の前 6、`apps/api/test/vitest.setup.ts` の `process.env.X = …` の前 4、`eslint.config.js`・`metro.config.js` 4、テストの `describe`・`beforeAll` の前 3）
  - 配列の要素（公開するパスの一覧の文字列など）6 か所
  - `export default defineConfig(…)` の前 3 か所、設定の関数の引数 3 か所、JSX の中 1 か所、re-export 1 か所、メソッドのつなぎの途中（`apps/api/src/env.ts` の `.superRefine(…)` の前）1 か所

**書き方**

| 見たもの | 数 |
|---|---|
| 中身が 3 行以上のコメント | 102 |
| 段落（空行）を含む JSDoc | 50 |
| 太字（`**`）を含むコメント | 22 |
| 「前者」「後者」を使うコメント | 1（queue の `worker.on("failed", …)`） |
| 1 行の内容を 1 行で書いた JSDoc（`/** … */`） | 0（すべて複数行形式） |

同じ文のコメントが 2 か所以上にあるのは 25 種類・102 か所。

- api-schema の区切りの `// ===` の行が 48 行（区切り 24 か所・9 ファイル。区切りの真ん中の行に、メソッド・パスと内容〈`GET /api/memo - メモ一覧取得`〉を書いている）
- admin のデモの「保存の代わりにログを出して、ダイアログを閉じる」が 7 か所
- api-schema の「パスパラメータ `:id` を検証するスキーマ」が 3 か所
- api・cron・worker の `env.ts` の `SERVICE_VERSION`・`TELEMETRY_LOG_LEVEL` の説明が 3 か所ずつ
- web と admin で同じ処理をするファイル（サインアウトの Route Handler・ログアウトの Server Action・`api-client.ts`・`auth.ts` と `auth-cookies.ts`・`proxy.ts`・`env.ts`）に、同じ説明と理由が 2 か所ずつ（16 種類）
- api の一般ユーザーと admin の dev-login の Controller に、同じ理由が 2 か所
- admin のユーザー詳細とプロフィールの「見た目は TailAdmin のデモのプロフィール画面に合わせる」が 2 か所
- logger の pino と winston のテストに、同じ関数の説明が 2 か所

**エディタの表示**

| 書いた場所 | ホバーに出るか | 出典 |
|---|---|---|
| 関数の中で宣言した名前付き関数の JSDoc | 出る | テストで確認: TypeScript 5.9.3 の language service で、関数の中で宣言した関数を呼んでいるところの quick info を取ると、JSDoc の文が入っていた |
| `z.object({ … })` のプロパティの JSDoc | 出る | テストで確認: api の `src/` に置いた仮想のファイルで、`schema.parse(process.env)` の結果のプロパティの quick info を取ると、プロパティに付けた JSDoc の文が入っていた |

### 挙動 — queue のコメント

| 場所 | 今のコメント | 出典 |
|---|---|---|
| `isTerminalJobFailure` の説明 | 3 段落。「終局」「1 オリジン」・太字を使い、`+1` すると最終失敗を 1 回早く error にすること、`UnrecoverableError` だと回数だけでは誤判定することまで書いている | C7 |
| `isTerminalJobFailure` の中 | 2 つの条件の直前に、説明と同じ理由を `/** */` で書いている | C7 |
| `startBullMQWorker` の説明 | 「終局は error、リトライされるものは warn」 | C8 |
| `worker.on("failed", …)` の直前 | 2 段落・4 文。「前者」「後者」で warn と error に分ける理由と、最終失敗したジョブは `removeOnFail` の期間だけ残り、再投入できることを書いている | C9 |
| `JobMessage` の `attemptsMade` の説明 | 「0 オリジン（初回の実行で 0）」 | C10 |
| queue のテスト | テスト名 5 つとコメント 1 つで「終局」を使っている | C11 |
| `docs/tech-stack/bullmq.md` | 「終局」が 3 か所、「1 オリジン」が 1 か所。判定の条件が 2 つある理由を表で書いている | C12 |

<details><summary>コード・ドキュメント（6 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C7 | `packages/queue/src/bullmq/queue.ts:71` | `isTerminalJobFailure` の説明と、中の 2 つのコメント |
| C8 | `packages/queue/src/bullmq/queue.ts:101` | `startBullMQWorker` の説明 |
| C9 | `packages/queue/src/bullmq/queue.ts:146` | `worker.on("failed", …)` の直前のコメント |
| C10 | `packages/queue/src/types/job-consumer.ts:2` | `attemptsMade` の説明 |
| C11 | `packages/queue/test/is-terminal-job-failure.test.ts:9` | 「終局」を使うテスト名 |
| C12 | `docs/tech-stack/bullmq.md:80` | ログの分け方と、判定の条件の表 |

</details>

### ライブラリと外部サービス

- BullMQ 6.9.3（`packages/queue` が使っているもの）
  - `failed` イベントは、`moveToFailed` が `attemptsMade` に 1 を足した後に出る。`failed` のリスナが受け取る `attemptsMade` は、失敗した回を数えた後の値（C13・C14）
  - リトライするのは、`attemptsMade + 1 < attempts` で、エラーが `UnrecoverableError` でなく、`maxStartedAttempts` に達していないとき。`UnrecoverableError` は回数が残っていてもリトライされない（C13）。このリポジトリは `maxStartedAttempts` を設定していない
  - queue の既定は `attempts: 3`（C15）
- TypeScript 5.9.3（コメントを数えるのとホバーの確かめに使った）

<details><summary>コード・ドキュメント（3 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C13 | `node_modules/bullmq/dist/cjs/classes/job.js:452`（`shouldRetryJob`）・`job.js:477`（`moveToFailed`） | リトライするかを決め、失敗の処理の最後に `this.attemptsMade += 1` する |
| C14 | `node_modules/bullmq/dist/cjs/classes/worker.js:666` | `job.moveToFailed(…)` の後に `emit('failed', job, err, 'active')` する |
| C15 | `packages/queue/src/bullmq/queue.ts:23` | 積むときの既定の `attempts: 3` |

</details>

### 未確認のこと

- 1 つ 1 つのコメントの中身がコードやライブラリの挙動と合っているかは、まだ確かめていない。app・package ごとの PR で、`coding-style` skill の判定の表に沿って確かめる

## 質問

### R1. 関数の中で宣言する名前付き関数の説明は `/** */` のままにするか

関数の中の `/** */` 326 か所のうち 84 か所は、関数の中で宣言する名前付き関数（React のコンポーネントの中のイベントハンドラなど）の説明。issue の表の「宣言の説明は JSDoc」と「関数の中は `//`」の両方に当たり、完了条件は「関数の中に `/** */` が無い」になっている。エディタはこの JSDoc もホバーで見せる。

- a. `/** */` のままにする。完了条件は「関数の中の文・式の直前に `/** */` が無い」と読む（推奨。宣言を JSDoc にする理由〈ホバーで見せる〉が当てはまるため）
- b. `//` にする（関数の中には `/** */` を置かない）

**回答**: a（2026-12-30）

### R2. 宣言でも関数の中でもないところのコメントは `//` にするか

関数の外の `/** */` のうち 32 か所は、宣言の説明ではない（`apps/api/src/index.ts` のファイルの直下の `app.use(…)` の前、公開するパスの配列の要素の前、`export default defineConfig(…)` の前など）。issue の表のどちらにも当たらない。どれもホバーには出ない。

- a. `//` にする（推奨。関数の中と同じく、どこにも表示されないため）
- b. `/** */` のままにする

**回答**: a（2026-12-30）

### R3. api-schema のエンドポイントの区切り（`// ===` の 3 行）をどうするか

api-schema は 1 つのファイルに複数のエンドポイントのスキーマを置き、`// ===` の 3 行の区切り（24 か所）の真ん中にメソッド・パスと内容を書いている。スキーマの名前（`getMemoListResponseSchema`）からは、メソッドとパスは読めない。「コメントルール」を消すと、この区切りの決まりも無くなる。

- a. `// GET /api/memo - メモ一覧取得` の 1 行にし、`===` の行を消す（推奨。メソッドとパスは残し、飾りの行だけを消す）
- b. 今の 3 行のまま残す
- c. 区切りを消す

**回答**: a（2026-12-30）
