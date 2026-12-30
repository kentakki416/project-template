# PR 2 — queue のコメントを見直す

## 何をするか

`packages/queue` のコメントを見直す。issue の例のとおり `isTerminalJobFailure` の説明を短くし、テスト名と `docs/tech-stack/bullmq.md` から「終局」「1 オリジン」を無くす。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `packages/queue` の TS・JS のファイル（テストと設定ファイルを含む）
- コメント: `/** */` 53 か所（17 ファイル）。うち書式を変えるもの 16 か所、長いもの（3 行以上・段落・太字）12 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」・「queue（PR 2）」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- テストは Redis（`REDIS_URL`。無ければ `redis://localhost:6380`）を使う。動かす前に、Redis が動いていて、ポートがほかのプロジェクトの Docker と重なっていないかを確かめる

## 処理の流れ

1. `git fetch origin main` して、`origin/main` から作業ブランチを切る
2. `isTerminalJobFailure`・`startBullMQWorker` の説明、`worker.on("failed", …)` の直前のコメント、`JobMessage` の `attemptsMade` の説明を、2-design.md の「queue（PR 2）」の文にする。`isTerminalJobFailure` の中の 2 つのコメントは、2-design.md のコード例のとおり、各条件の直前の `//` にする
3. `test/is-terminal-job-failure.test.ts` のテスト名 6 つと、最後のテストの前のコメントを、2-design.md の表のとおりに直す
4. `docs/tech-stack/bullmq.md` の「終局」を「もうリトライされない失敗」に、「1 オリジン」を「失敗した回を数えた後の値（初回の失敗で 1）」にする。言い換えた後に文がつながるように、前後も直す
5. 「変えるファイル」のファイルを開き、コメントを上から 1 つずつ読む。`coding-style` skill の「関数の説明コメント」と「コメントの判定」の表で、残す・消す・短くする・対象の行の直前に移すを決める（よくある形の扱いは 2-design.md の「中身の直し方」）
   - 名前を変えれば要らなくなるコメントは、ファイルの中だけで使う名前なら、名前を変えてコメントを消す。export している名前なら、コメントで残す
   - ライブラリ・OS・ブラウザの挙動を書いたコメントは、`node_modules` の実装か公式の文書で確かめてから残す。確かめられなければ消す
   - コメントとコードが合っていなければ、コメントを直す。コードの方が誤っていそうなら、コードは直さずに issue を作り、PR 本文に issue の番号を書く
6. 残すコメントの書式を直す。宣言の説明と、関数の中で宣言する名前付きの関数の説明は、`/** */` の複数行形式のまま。関数の中の文・式の直前と、関数の外で宣言でない場所は `//` にする（2 行なら各行を `//` で始める）
7. 説明の無い名前付きの関数があれば、何をするか・何を返すかを 1〜2 文で足す。interface を実装したメソッドと constructor には足さない
8. `pnpm lint:fix` を実行する
9. 確かめるスクリプト（下の「動作確認」）を動かす。何か出たら、その行の書式を直してもう一度動かす
10. `pnpm --filter @repo/queue lint`・`pnpm --filter @repo/queue build`・`pnpm --filter @repo/queue test` を動かす。落ちたら、閉じていない `/**` などの壊れたコメントか、変えた名前の直し漏れを直す
11. `coding-style` skill で差分を見直し、create-pr skill で PR を出す。名前を変えたときは、変えた名前を PR 本文に並べる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/queue/src/bullmq/job-counts-recorder.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `packages/queue/src/bullmq/queue.ts` | 変更 | 関数の中の 8 か所を `//` に。長いコメント 8 か所を 1〜2 文に（段落 2・太字 2）。`isTerminalJobFailure`・`startBullMQWorker`・`worker.on("failed")` の直前は、2-design.md の文にする |
| `packages/queue/src/bullmq/telemetry.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に |
| `packages/queue/src/jobs/process-memo.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `packages/queue/src/jobs/track-event.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に |
| `packages/queue/src/types/job-consumer.ts` | 変更 | `attemptsMade` の説明を「これまでに失敗した回数。初回の実行で 0」に |
| `packages/queue/test/bullmq-queue.test.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `packages/queue/test/bullmq-telemetry.test.ts` | 変更 | 関数の中の 1 か所を `//` に。関数の外の宣言でない場所の 1 か所を `//` に |
| `packages/queue/test/helper.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 2 か所を 1〜2 文に（太字 2） |
| `packages/queue/test/is-terminal-job-failure.test.ts` | 変更 | 関数の中の 1 か所を `//` に。テスト名 6 つと、最後のテストの前のコメントを直す |
| `docs/tech-stack/bullmq.md` | 変更 | 「終局」3 か所と「1 オリジン」1 か所を言い換える |
| そのほかの 7 ファイル | 変更（要るときだけ） | 書式はそのまま。読んで、消す・短くするものだけ直す |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'packages/queue/*' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main では 16 行出る）
- `pnpm --filter @repo/queue lint`・`pnpm --filter @repo/queue build`・`pnpm --filter @repo/queue test` が通る。テストの数は main と同じ
- `git diff origin/main -- packages/queue | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行と、テスト名の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
- `git grep -n -e 終局 -e '[01] オリジン'` が何も出さない（今の main では 18 行出る。ほかの場所には無いので、この PR で 0 になる）
- `pnpm --filter @repo/queue test` の結果に、名前を変えた 6 つのテストが新しい名前で出て、すべて通る
