# PR 5 — docs: packages の factory の決まりと、その理由を書く

## 何をするか

PR 1〜4 で揃えた形を、プロジェクトの決まりとしてルートの `CLAUDE.md` に書き、その理由・採らなかった案・例外の理由を `packages/README.md`（新規）に書く。コードは変えない。lint は足さない（D10）。

## 対象

- 文書: ルートの `CLAUDE.md`・`packages/README.md`（新規）・ルートの `README.md`
- 設計: [2-design.md の「揃える形」](../2-design.md#揃える形)

## 処理の流れ

1. ルートの `CLAUDE.md` の「packages/ の決まり」に 6 を足す。中身は設計の「揃える形」の 1〜4 と、例外の一覧（名前と揃えないところだけ。理由は書かず、`packages/README.md` を指す）
2. ルートの `CLAUDE.md` の「ディレクトリと責務」の表の `packages/` の行の「client を作るものは factory だけを export し、各 app の `src/index.ts` で 1 回作って Repository に渡す」を、「外部サービスにつなぐものは factory で作らせ（形は「packages/ の決まり」の 6）、各 app の `src/index.ts` で 1 回作って Repository に渡す」に直す
3. `packages/README.md` を作る。節は「何か」「設計思想」「例外」の 3 つ
   - 何か: `packages/` は技術の部品の置き場所で、決まりはルートの `CLAUDE.md` の「packages/ の決まり」にあること（決まりそのものは書き写さない）
   - 設計思想: factory の形を採る理由（app が実装の class を知らずに済み、実装を足しても app が変わらない／`type` の union にすると、`type` ごとに要る値だけを要求でき、`none` のときに接続先を求めずに済む／env の検証が入口の `env.ts` 1 か所に集まり、テストでは値を渡すだけで接続先を替えられる）。採らなかった案（app が実装の class を選ぶ: 実装を替えると app も変わる／package が env を読む: どの env を読むかが package の中に散り、テストで env を書き換えないと接続先を替えられない）
   - 例外: otel・redis と db の `type`・logger・作るものが無い package・package の CLI の、それぞれの理由（設計の例外の表の「理由」の列）
   - コードの例・package の一覧・ファイルのパスは書かない（package の一覧はルートの README にある）
4. ルートの `README.md` の packages の表の前か後に、「packages の作り方の決まりの理由は `packages/README.md`」の 1 行を足す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `CLAUDE.md` | 変更 | 「packages/ の決まり」の 6 と、「ディレクトリと責務」の表の `packages/` の行 |
| `packages/README.md` | 新規 | 理由・採らなかった案・例外の理由。決まりそのものとコードの例は書かない |
| `README.md` | 変更 | `packages/README.md` への 1 行 |

## 動作確認

- `CLAUDE.md` と `packages/README.md` に同じ説明が無い（決まりは `CLAUDE.md`、理由は `packages/README.md` だけにある）
- 決まりの 1〜4 と例外が、PR 1〜4 を入れた後のコードと合っている
  - `grep -rn "export.*class\|export {.*Storage\|export {.*Tracker" packages/*/src/index.ts` で実装の class が出てこない
  - `grep -rn "process.env" packages/*/src` が logger のファイルだけ
- ルートの `CLAUDE.md` から `packages/README.md` へのリンクと、ルートの `README.md` からのリンクが開ける
