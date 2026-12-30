# PR 20 — mobile のコメントを見直す

## 何をするか

`apps/mobile` のコメントを見直す。`scripts/reset-project.js` の `moveDirectories` に説明を足す。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `apps/mobile` の TS・JS のファイル（テストと設定ファイルを含む）
- コメント: `/** */` 60 か所（32 ファイル）。うち書式を変えるもの 10 か所、長いもの（3 行以上・段落・太字）5 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- 部品の中で宣言している名前付きの関数の説明（11 か所）は `/** */` のまま残す（R1）

## 処理の流れ

1. `git fetch origin main` して、`origin/main` から作業ブランチを切る
2. `scripts/reset-project.js` の `moveDirectories` に、何をするかの説明を足す。ファイルの先頭の英語のコメント（Expo のひな形から来たもの）も、ほかのコメントと同じく見直す
3. 「変えるファイル」のファイルを開き、コメントを上から 1 つずつ読む。`coding-style` skill の「関数の説明コメント」と「コメントの判定」の表で、残す・消す・短くする・対象の行の直前に移すを決める（よくある形の扱いは 2-design.md の「中身の直し方」）
   - 名前を変えれば要らなくなるコメントは、ファイルの中だけで使う名前なら、名前を変えてコメントを消す。export している名前なら、コメントで残す
   - ライブラリ・OS・ブラウザの挙動を書いたコメントは、`node_modules` の実装か公式の文書で確かめてから残す。確かめられなければ消す
   - コメントとコードが合っていなければ、コメントを直す。コードの方が誤っていそうなら、コードは直さずに issue を作り、PR 本文に issue の番号を書く
4. 残すコメントの書式を直す。宣言の説明と、関数の中で宣言する名前付きの関数の説明は、`/** */` の複数行形式のまま。関数の中の文・式の直前と、関数の外で宣言でない場所は `//` にする（2 行なら各行を `//` で始める）
5. 説明の無い名前付きの関数があれば、何をするか・何を返すかを 1〜2 文で足す。interface を実装したメソッドと constructor には足さない
6. `pnpm lint:fix` を実行する
7. 確かめるスクリプト（下の「動作確認」）を動かす。何か出たら、その行の書式を直してもう一度動かす
8. `pnpm --filter mobile lint`・`pnpm --filter mobile exec tsc --noEmit` を動かす。落ちたら、閉じていない `/**` などの壊れたコメントか、変えた名前の直し漏れを直す
9. `coding-style` skill で差分を見直し、create-pr skill で PR を出す。名前を変えたときは、変えた名前を PR 本文に並べる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `apps/mobile/eslint.config.js` | 変更 | 関数の外の宣言でない場所の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/mobile/metro.config.js` | 変更 | 関数の外の宣言でない場所の 2 か所を `//` に |
| `apps/mobile/scripts/reset-project.js` | 変更 | 長いコメント 1 か所を 1〜2 文に。`moveDirectories` に説明を足す |
| `apps/mobile/src/components/ui/ExternalLink.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/mobile/src/components/ui/IconSymbol.tsx` | 変更 | 長いコメント 1 か所を 1〜2 文に |
| `apps/mobile/src/env.ts` | 変更 | 長いコメント 2 か所を 1〜2 文に（段落 1・太字 1） |
| `apps/mobile/src/features/memo/memo.store.ts` | 変更 | 関数の中の 5 か所を `//` に |
| `apps/mobile/src/hooks/use-color-scheme.web.ts` | 変更 | 関数の中の 1 か所を `//` に |
| そのほかの 24 ファイル | 変更（要るときだけ） | 書式はそのまま。読んで、消す・短くするものだけ直す |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'apps/mobile/*' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main では 10 行出る）
- `pnpm --filter mobile lint`・`pnpm --filter mobile exec tsc --noEmit` が通る
- `git diff origin/main -- apps/mobile | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
