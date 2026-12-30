# PR 1 — CLAUDE.md からコメントの決まりを消す

## 何をするか

ルート・`domain/api-schema`・`apps/cron` の `CLAUDE.md` から、コメントの書き方の決まりを消す。PR 2〜20 は、この PR の merge の後に `coding-style` skill の書式でコメントを直す。

## 対象

- 文書だけ。コードは変えない
- 設計: [2-design.md](../2-design.md) の「文書（PR 1）」と D4

## 処理の流れ

1. `git fetch origin main` して、`origin/main` から作業ブランチを切る
2. ルートの `CLAUDE.md` を直す
   1. 「コーディング規約」の冒頭の太字の文の「lint が見ない規約（以下）」を「lint が見ない規約（以下の決まりと、コメントの書き方）」にする（D4）
   2. 「関数とコメント」の節の最後の 2 つの項目（「関数には、何のための関数か…説明コメントを付ける」と「ブロックコメントは `/** */`…」）を消す
   3. 節の名前を「関数とコメント」から「関数」にする
3. `domain/api-schema/CLAUDE.md` を直す
   1. 「コメントルール」の節を、見出しからコード例まで消す
   2. 「値の集合（enum）は `@repo/domain` から作る」のコード例から、`membershipTierSchema` の前の `/** 会員種別のスキーマ */`（3 行）を消す
4. `apps/cron/CLAUDE.md` を直す
   1. 「レイヤード設計のルール」の「コメント」の項目を消す
   2. `service/<domain>/` の項目の「ルートの `CLAUDE.md` の「関数とコメント」」を「ルートの `CLAUDE.md` の「関数」」にする
5. ルートの `README.md` の「コーディング規約」の文の「命名・コメント・関数の書き方など」を「命名・関数の書き方など」にする
6. `git grep -n -e 関数とコメント -e コメントルール -e ブロックコメントは` で、消した節を指している文が残っていないかを確かめる。残っていたら直す
7. create-pr skill で PR を出す。PR 本文に、コメントの書き方は `coding-style` skill に任せ、PR 2〜20 でコードのコメントを直すことを書く

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `CLAUDE.md` | 変更 | 「コーディング規約」の冒頭の文を直す。「関数とコメント」の最後の 2 項目を消し、節の名前を「関数」にする |
| `domain/api-schema/CLAUDE.md` | 変更 | 「コメントルール」の節を消す。enum のコード例のコメントを消す |
| `apps/cron/CLAUDE.md` | 変更 | 「コメント」の項目を消す。「関数とコメント」を「関数」にする |
| `README.md` | 変更 | 「コーディング規約」の文から「コメント・」を外す |
| `domain/api-schema/README.md` | 変更 | `CLAUDE.md` を指す案内から「コメントの形・」を外す（セルフレビューで足した） |

<details><summary>コード例</summary>

ルートの `CLAUDE.md` の「コーディング規約」の冒頭の文（直した後）:

```markdown
ESLint v9 flat config。**ファイル変更後は `pnpm lint:fix` を実行し、コミットの前に `coding-style` skill で lint が見ない規約（以下の決まりと、コメントの書き方）を差分に対して見直す。** ルールの実体は `packages/eslint-config/`。…
```

`domain/api-schema/CLAUDE.md` の enum のコード例（直した後）:

```typescript
import { MEMBERSHIP_TIERS } from "@repo/domain"

export const membershipTierSchema = z.enum(MEMBERSHIP_TIERS)
```

</details>

## 動作確認

- `git grep -n -e 関数とコメント -e コメントルール -e ブロックコメントは -- ':!docs/kentakki416'` が、`packages/db/test/migrate/online-statement.test.ts` の 1 行（SQL のコメントの話のテスト名）だけを出す（今の main では 5 行出る）
- `grep -n '^### 関数$' CLAUDE.md` が 1 行出て、cron の `CLAUDE.md` が指す節がルートの `CLAUDE.md` にあることを確かめる
- GitHub の PR の画面で、3 つの `CLAUDE.md` と `README.md` の表示が崩れていない（見出し・コードブロックが閉じている）ことを確かめる
