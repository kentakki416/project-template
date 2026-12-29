# PR 8 — logger: 値で伏せる redact

## 何をするか

`@repo/logger` で、ログの文字列の中の email・JWT・Bearer トークン・カード番号（Luhn の検査に通るもの）を `[REDACTED]` にする。キーの名前で伏せる今の仕組み（`REDACT_KEYS`）は残す。pino・winston・console のどれでも、stdout と OTLP（pino・winston の計装が送るもの）の両方に効く。前提の PR は無い。

## 対象

- [2-design.md](../2-design.md) の「送り先に個人情報を出さない」の 1 段目（D11・D12）
- `packages/logger`

## 処理の流れ

1. `redact.ts` に、文字列の中の値を伏せる関数を足す。当たった部分だけを `[REDACTED]` にし、ほかは残す
   1. JWT: `eyJ` で始まる、`.` でつないだ 3 つの base64url
   2. Bearer トークン: `Bearer`（大文字小文字を区別しない）の後のトークンの部分
   3. email
   4. カード番号: 13〜19 桁の数字（間のスペース・ハイフンを許す）で、前後が数字でなく、Luhn の検査に通るもの
   5. 文字列に `@`・`eyJ`・`bearer`・13 桁以上の数字の並びが無ければ、正規表現を当てずに返す（ログのたびに走るため）
2. `redactValue` を、キーで伏せたうえで、文字列の値にも 1 を当てるようにする（配列・オブジェクトの中も）
3. 各ロガーで、message と、error の message・stack にも 1 を当てる
   1. pino: `PinoLogger` の各メソッドで、metadata を `redactMetadata` に通してから pino に渡す。pino の `redact`（キー）は、mixin で足すログのコンテキストにも効くので残す
   2. winston・console: 今 `redactMetadata` に通しているところはそのまま。message と、error の message・stack を足す前に 1 を当てる
4. `packages/logger` にテストを用意する（今はテストが無い。vitest の設定と `test` の script は `packages/otel` に合わせる）
5. `packages/logger/README.md` の、ログで伏せるものの説明に、値で伏せるものを足す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/logger/src/redact.ts` | 変更 | 値で伏せる関数、`redactValue` で文字列にも当てる |
| `packages/logger/src/{pino,winston,console}-logger.ts` | 変更 | message・error にも当てる、pino は metadata も通す |
| `packages/logger/test/redact.test.ts` | 新規 | 伏せる値・伏せない値 |
| `packages/logger/test/{pino,winston,console}-logger.test.ts` | 新規 | stdout に出たものが伏せられている |
| `packages/logger/package.json`・`vitest.config.ts` | 変更・新規 | テストの設定 |
| `packages/logger/README.md` | 変更 | 値で伏せるもの |

## 動作確認

- `redact.test.ts`（伏せる）
  - message・metadata の入れ子・配列の中の email
  - JWT、`Authorization: Bearer abc.def` の文字列のトークンの部分
  - `4242 4242 4242 4242`・`4242-4242-4242-4242`・`4242424242424242`
  - drizzle のエラーの message の形（`Failed query: ... params: a@example.com`）
- `redact.test.ts`（伏せない）
  - UUID、32 桁の hex（trace ID）、13 桁の時刻（`1767000000000`）、10 桁の数字
  - Luhn に通らない 16 桁の数字、20 桁以上の数字の並び（その一部が Luhn に通っても）
  - `@repo/logger` のような、email の形でない `@`
- 各ロガーのテスト: stdout（console は `console.*`）に出たものに、元の email・JWT が無く `[REDACTED]` がある。キーで伏せる今の挙動（`password` など）も変わらない
- ローカルで api を起動し、warn・error のログに email を入れて出す（一時的なコードで。コミットしない）と、stdout と ClickStack のログの本文の両方で伏せられている
