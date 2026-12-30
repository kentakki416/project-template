# PR 13 — domain/api-schema のコメントを見直す

## 何をするか

`domain/api-schema` のコメントと、README のコード例のコメントを見直す。エンドポイントの区切りを 1 行にする（R3）。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `domain/api-schema` の TS・JS のファイル（テストと設定ファイルを含む）
- コメント: `/** */` 38 か所（9 ファイル）。うち書式を変えるもの 0 か所、長いもの（3 行以上・段落・太字）6 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- `memo.ts` の「パスパラメータ `:id` を検証するスキーマ」3 か所は名前の言い換えなので消す
- PR 1 で `domain/api-schema/CLAUDE.md` の「コメントルール」を消しているので、スキーマの説明も、名前の言い換えなら消す

## 処理の流れ

1. `git fetch origin main` して、`origin/main` から作業ブランチを切る
2. エンドポイントの区切り（`// ===` の行・メソッドとパスの行・`// ===` の行の 3 行）を、真ん中の行だけの 1 行（`// GET /api/memo - メモ一覧取得`）にする。24 か所
3. 「変えるファイル」のファイルを開き、コメントを上から 1 つずつ読む。`coding-style` skill の「関数の説明コメント」と「コメントの判定」の表で、残す・消す・短くする・対象の行の直前に移すを決める（よくある形の扱いは 2-design.md の「中身の直し方」）
   - 名前を変えれば要らなくなるコメントは、ファイルの中だけで使う名前なら、名前を変えてコメントを消す。export している名前なら、コメントで残す
   - ライブラリ・OS・ブラウザの挙動を書いたコメントは、`node_modules` の実装か公式の文書で確かめてから残す。確かめられなければ消す
   - コメントとコードが合っていなければ、コメントを直す。コードの方が誤っていそうなら、コードは直さずに issue を作り、PR 本文に issue の番号を書く
4. 残すコメントの書式を直す。宣言の説明と、関数の中で宣言する名前付きの関数の説明は、`/** */` の複数行形式のまま。関数の中の文・式の直前と、関数の外で宣言でない場所は `//` にする（2 行なら各行を `//` で始める）
5. 説明の無い名前付きの関数があれば、何をするか・何を返すかを 1〜2 文で足す。interface を実装したメソッドと constructor には足さない
6. `pnpm lint:fix` を実行する
7. 確かめるスクリプト（下の「動作確認」）を動かす。何か出たら、その行の書式を直してもう一度動かす
8. `pnpm --filter @repo/api-schema lint`・`pnpm --filter @repo/api-schema build` を動かす。落ちたら、閉じていない `/**` などの壊れたコメントか、変えた名前の直し漏れを直す
9. `coding-style` skill で差分を見直し、create-pr skill で PR を出す。名前を変えたときは、変えた名前を PR 本文に並べる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `domain/api-schema/src/api-schema/admin/auth.ts` | 変更 | 区切り 4 か所を 1 行に |
| `domain/api-schema/src/api-schema/admin/me.ts` | 変更 | 区切り 1 か所を 1 行に |
| `domain/api-schema/src/api-schema/admin/user.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1）。区切り 2 か所を 1 行に |
| `domain/api-schema/src/api-schema/auth.ts` | 変更 | 長いコメント 3 か所を 1〜2 文に（段落 2）。区切り 4 か所を 1 行に |
| `domain/api-schema/src/api-schema/common.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1）。区切り 3 か所を 1 行に |
| `domain/api-schema/src/api-schema/event.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1・太字 1）。区切り 1 か所を 1 行に |
| `domain/api-schema/src/api-schema/health.ts` | 変更 | 区切り 2 か所を 1 行に |
| `domain/api-schema/src/api-schema/memo.ts` | 変更 | 区切り 6 か所を 1 行に |
| `domain/api-schema/src/api-schema/user.ts` | 変更 | 区切り 1 か所を 1 行に |
| `domain/api-schema/README.md` | 変更 | コード例の `/** */` 5 か所を、コードと同じ書式に直す（D5） |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'domain/api-schema/*' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main でも何も出ない。中身を直した後に、書式を誤っていないかを見る）
- `pnpm --filter @repo/api-schema lint`・`pnpm --filter @repo/api-schema build` が通る
- `git diff origin/main -- domain/api-schema | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
- `git grep -n '// ===' -- domain/api-schema/src` が何も出さない（今の main では 48 行出る）
