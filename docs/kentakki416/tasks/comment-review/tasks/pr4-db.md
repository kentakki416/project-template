# PR 4 — db のコメントを見直す

## 何をするか

`packages/db`（`src/`・migrate と drizzle のコマンド・テスト）のコメントと、README のコード例のコメントを見直す。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `packages/db` の TS・JS のファイル（テストと設定ファイルを含む）
- コメント: `/** */` 79 か所（21 ファイル）。うち書式を変えるもの 21 か所、長いもの（3 行以上・段落・太字）8 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- `/* eslint-disable no-console */`（コマンドの 4 ファイル）は今のまま残す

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
7. `pnpm --filter @repo/db lint`・`pnpm --filter @repo/db build`・`pnpm --filter @repo/db test` を動かす。落ちたら、閉じていない `/**` などの壊れたコメントか、変えた名前の直し漏れを直す
8. `coding-style` skill で差分を見直し、create-pr skill で PR を出す。名前を変えたときは、変えた名前を PR 本文に並べる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/db/drizzle/create-admin.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `packages/db/drizzle/drizzle.config.ts` | 変更 | 関数の外の宣言でない場所の 1 か所を `//` に |
| `packages/db/drizzle/seed.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `packages/db/eslint.config.js` | 変更 | 関数の外の宣言でない場所の 1 か所を `//` に |
| `packages/db/migrate/env.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1） |
| `packages/db/migrate/migrate.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `packages/db/migrate/online-statement.ts` | 変更 | 関数の中の 4 か所を `//` に |
| `packages/db/migrate/run-drizzle-kit.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `packages/db/migrate/run-migrations.ts` | 変更 | 関数の中の 3 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `packages/db/migrate/split-online-statements.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `packages/db/src/drizzle/client.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 3 か所を 1〜2 文に（太字 1） |
| `packages/db/src/drizzle/schema/auth-account.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1） |
| `packages/db/src/index.ts` | 変更 | 関数の外の宣言でない場所の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `packages/db/test/migrate/run-migrations.test.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `packages/db/test/migrate/support/fake-sql-executor.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `packages/db/README.md` | 変更 | コード例の `/** */` 2 か所を、コードと同じ書式に直す（D5） |
| そのほかの 6 ファイル | 変更（要るときだけ） | 書式はそのまま。読んで、消す・短くするものだけ直す |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'packages/db/*' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main では 21 行出る）
- `pnpm --filter @repo/db lint`・`pnpm --filter @repo/db build`・`pnpm --filter @repo/db test` が通る。テストの数は main と同じ
- `git diff origin/main -- packages/db | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
