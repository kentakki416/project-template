# PR 19 — admin（デモ）のコメントを見直す

## 何をするか

`apps/admin` のデモ（TailAdmin の画面）のコメントを見直す。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `apps/admin` のうち、パスに `/demo/` を含むファイル（`src/app/(dashboard)/demo/`・`src/app/(auth)/demo/`・`src/components/demo/`）
- コメント: `/** */` 121 か所（79 ファイル）。うち書式を変えるもの 8 か所、長いもの（3 行以上・段落・太字）0 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- 「保存の代わりにログを出して、ダイアログを閉じる」（7 か所）・「右上のメニューの開閉を切り替える」「右上のメニューを閉じる」（3 か所ずつ）・「選んだ値をログに出す」（2 か所）は、別々の部品の中の関数の説明なので、それぞれに残す
- 部品の中で宣言している名前付きの関数の説明（27 か所）は `/** */` のまま残す（R1）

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
7. `pnpm --filter admin lint`・`pnpm --filter admin build` を動かす。落ちたら、閉じていない `/**` などの壊れたコメントか、変えた名前の直し漏れを直す
8. `coding-style` skill で差分を見直し、create-pr skill で PR を出す。名前を変えたときは、変えた名前を PR 本文に並べる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `apps/admin/src/components/demo/charts/line/LineChartThree.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/demo/charts/line/LineChartTwo.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/demo/charts/pie/PieChartThree.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/demo/charts/pie/PieChartTwo.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/demo/charts/radar/RadarChartThree.tsx` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/admin/src/components/demo/charts/radar/RadarChartTwo.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/demo/ecommerce/CountryMap.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| そのほかの 72 ファイル | 変更（要るときだけ） | 書式はそのまま。読んで、消す・短くするものだけ直す |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'apps/admin/**/demo/**' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main では 8 行出る）
- `pnpm --filter admin lint`・`pnpm --filter admin build` が通る
- `git diff origin/main -- apps/admin | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
- 名前を変えた部品・処理があれば、`verify-web-page` skill で、それを使う画面を開いて前と同じに動くことを確かめる。名前を変えていなければ、画面は開かなくてよい（コメントは画面に出ない）
