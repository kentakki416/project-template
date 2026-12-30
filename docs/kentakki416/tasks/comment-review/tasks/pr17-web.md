# PR 17 — web のコメントを見直す

## 何をするか

`apps/web` のコメントを見直す。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `apps/web` の TS・JS のファイル（テストと設定ファイルを含む）
- コメント: `/** */` 106 か所（42 ファイル）。うち書式を変えるもの 31 か所、長いもの（3 行以上・段落・太字）11 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- admin にも同じ処理をするファイルがあり、同じ説明と理由が書いてある（サインアウトの Route Handler・`features/auth/auth.actions.ts`・`libs/api-client.ts`・`libs/auth.ts`〈admin は `libs/auth-cookies.ts`〉・`proxy.ts`・`env.ts`）。それぞれの app に残し、文を揃える（D2）。admin の PR が先に merge されていたら、その文に合わせる
- `features/memo/memo.api.ts` の説明は mobile にも同じ文がある。同じく、それぞれに残す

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
7. `pnpm --filter web lint`・`pnpm --filter web build` を動かす。落ちたら、閉じていない `/**` などの壊れたコメントか、変えた名前の直し漏れを直す
8. `coding-style` skill で差分を見直し、create-pr skill で PR を出す。名前を変えたときは、変えた名前を PR 本文に並べる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `apps/web/eslint.config.mjs` | 変更 | 関数の外の宣言でない場所の 1 か所を `//` に |
| `apps/web/src/app/api/auth/signout/route.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/web/src/app/api/dev/login/route.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/web/src/app/api/events/route.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 2 か所を 1〜2 文に（太字 1） |
| `apps/web/src/app/api/memos/route.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/web/src/app/memos/actions.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/web/src/app/not-found.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/web/src/app/sign-in/actions.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/web/src/app/sign-in/page.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/web/src/components/features/memo/MemoSearch.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/web/src/components/features/memo/SearchableMemoList.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/web/src/components/features/user/user-bot-animation.tsx` | 変更 | 長いコメント 1 か所を 1〜2 文に |
| `apps/web/src/components/ui/SubmitButton.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/web/src/components/ui/TrackEvent.tsx` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/web/src/features/memo/memo.store.ts` | 変更 | 関数の中の 3 か所を `//` に |
| `apps/web/src/libs/api-client.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 2 か所を 1〜2 文に（段落 2） |
| `apps/web/src/libs/auth.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/web/src/libs/event-tracker.ts` | 変更 | 関数の中の 3 か所を `//` に |
| `apps/web/src/proxy.ts` | 変更 | 関数の中の 4 か所を `//` に。関数の外の宣言でない場所の 2 か所を `//` に。長いコメント 3 か所を 1〜2 文に（段落 1・太字 1） |
| そのほかの 23 ファイル | 変更（要るときだけ） | 書式はそのまま。読んで、消す・短くするものだけ直す |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'apps/web/*' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main では 31 行出る）
- `pnpm --filter web lint`・`pnpm --filter web build` が通る
- `git diff origin/main -- apps/web | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
- 名前を変えた部品・処理があれば、`verify-web-page` skill で、それを使う画面を開いて前と同じに動くことを確かめる。名前を変えていなければ、画面は開かなくてよい（コメントは画面に出ない）
