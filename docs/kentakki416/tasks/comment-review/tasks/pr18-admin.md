# PR 18 — admin（デモのほか）のコメントを見直す

## 何をするか

`apps/admin` のデモのほかのコメントを見直す。JSX の中のコメントを `{/* … */}` にする（D1）。PR 1（`CLAUDE.md` からコメントの決まりを消す）の merge の後に出す。PR 2〜20 は互いに依らない。

## 対象

- 範囲: `apps/admin` のうち、デモ（パスに `/demo/` を含むファイル）のほか
- コメント: `/** */` 281 か所（87 ファイル）。うち書式を変えるもの 49 か所、長いもの（3 行以上・段落・太字）16 か所
- 設計: [2-design.md](../2-design.md) の「書式」「中身の直し方」
- コードの動きは変えない。名前を変えるのは、ファイルの中だけで使う名前（export していない関数・変数）に限る（D3）
- web にも同じ処理をするファイルがあり、同じ説明と理由が書いてある（サインアウトの Route Handler・`features/auth/auth.actions.ts`・`libs/api-client.ts`・`libs/auth-cookies.ts`〈web は `libs/auth.ts`〉・`proxy.ts`・`env.ts`）。それぞれの app に残し、文を揃える（D2）。web の PR が先に merge されていたら、その文に合わせる
- JSX の中の `{/** … */}` 4 か所（サインイン画面・ユーザーの表・アバター・表のポップオーバー）は `{/* … */}` にする（D1）。ユーザーの表の 1 か所は関数の外（列の定義の中）にあるが、同じく `{/* … */}` にする
- 「見た目は TailAdmin のデモのプロフィール画面に合わせる」が `AdminProfileCards.tsx` と `UserDetailCards.tsx` にある。それぞれの部品の見た目の理由なので、要るなら両方に残す
- `DataTable.tsx` の `ServerModeProps` と `ClientModeProps` の `filters`・`search` に同じ説明がある。型の違うプロパティで、それぞれのホバーに出るので、両方に残す
- `eslint.config.mjs` のデモの import の制限のコメントは、デモを消す手順（`apps/admin/CLAUDE.md`）と食い違わないようにする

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
| `apps/admin/eslint.config.mjs` | 変更 | 関数の外の宣言でない場所の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/admin/src/app/(auth)/signin/actions.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/app/(auth)/signin/page.tsx` | 変更 | 関数の中の 2 か所を `//` に。JSX の中の 1 か所を `{/* */}` に |
| `apps/admin/src/app/(dashboard)/layout.tsx` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/admin/src/app/(dashboard)/users/[id]/page.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/app/(dashboard)/users/page.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/app/api/auth/callback/google/route.ts` | 変更 | 関数の中の 3 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/admin/src/app/api/auth/signout/route.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/admin/src/app/api/dev/login/route.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に |
| `apps/admin/src/components/features/auth/GoogleSignInButton.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/features/header/HeaderSearch.tsx` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/admin/src/components/features/profile/AdminProfileCards.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/features/user/BackToUserListButton.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/features/user/UserDetailCards.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/features/user/UserTable.tsx` | 変更 | JSX の中の 1 か所を `{/* */}` に |
| `apps/admin/src/components/layout/AppSidebar.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/ui/avatar/AvatarText.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/ui/avatar/UserAvatar.tsx` | 変更 | JSX の中の 1 か所を `{/* */}` に |
| `apps/admin/src/components/ui/dropdown/DropdownItem.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/ui/form/DatePicker.tsx` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/admin/src/components/ui/table/DataTable.tsx` | 変更 | 関数の中の 5 か所を `//` に。JSX の中の 1 か所を `{/* */}` に。長いコメント 2 か所を 1〜2 文に |
| `apps/admin/src/components/ui/table/Pagination.tsx` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/components/ui/tooltip/Tooltip.tsx` | 変更 | 関数の中の 3 か所を `//` に |
| `apps/admin/src/config/app.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/admin/src/features/notification/notification.api.ts` | 変更 | 関数の中の 1 か所を `//` に |
| `apps/admin/src/features/user/user-list-params.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/admin/src/libs/api-client.ts` | 変更 | 関数の中の 2 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/admin/src/libs/app-origin.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に |
| `apps/admin/src/libs/auth-cookies.ts` | 変更 | 関数の中の 1 か所を `//` に。長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/admin/src/libs/date.ts` | 変更 | 関数の中の 2 か所を `//` に |
| `apps/admin/src/libs/safe-redirect.ts` | 変更 | 長いコメント 1 か所を 1〜2 文に（段落 1） |
| `apps/admin/src/proxy.ts` | 変更 | 関数の中の 4 か所を `//` に。長いコメント 3 か所を 1〜2 文に（段落 1・太字 1） |
| そのほかの 55 ファイル | 変更（要るときだけ） | 書式はそのまま。読んで、消す・短くするものだけ直す |

## 動作確認

- 2-design.md の「テスト」のスクリプトを scratchpad に `check-comments.js` として置き、リポジトリのルートで `git ls-files -- 'apps/admin/*' ':!apps/admin/**/demo/**' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js` を動かして、何も出ないことを確かめる（今の main では 49 行出る）
- `pnpm --filter admin lint`・`pnpm --filter admin build` が通る
- `git diff origin/main -- apps/admin | grep -E '^[-+][^-+]' | grep -vE '^[-+]\s*(//|/\*|\*|\{/\*)'` で、コメントのほかに変わった行が、変えた名前の行だけであることを確かめる
- lint・build が見ないファイル（`test/`・コマンドのファイルなど）で名前を変えたときは、そのファイルを使うテストかコマンドを動かして確かめる
- 名前を変えた部品・処理があれば、`verify-web-page` skill で、それを使う画面を開いて前と同じに動くことを確かめる。名前を変えていなければ、画面は開かなくてよい（コメントは画面に出ない）
