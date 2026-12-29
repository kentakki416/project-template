# packages

`packages/` は、外部サービスにつなぐ部品と、業務に依らない道具の置き場所です。何を置いてよいか・factory の形などの決まりは、ルートの [`CLAUDE.md`](../CLAUDE.md) の「packages/ の決まり」にあります。ここには、その決まりにした理由と、決まりに揃えないものの理由を書きます。package の一覧はルートの [`README.md`](../README.md) にあります。

## 設計思想

### factory で作らせる

「packages/ の決まり」の 6 で、外部サービスにつなぐものを factory で作らせ、実装の class を export しないのは、次の理由からです。

- **app が実装の class を知らずに済む。** 実装を足す・替えるときは package の中で factory の分岐を足すだけで、app は config の `type` を替えるところのほかは変わりません
- **config を `type` で分けた union にすると、`type` ごとに要る値だけを要求できる。** 何もしない実装（`none`）を選んだ環境で、接続先を求めずに済みます。実装が 1 つでも union にしておくのは、実装を足すときに config の形と app の呼び方を変えずに済ませるためです
- **factory は env を読まず、値を引数で受け取る。** env の検証が app とコマンドの入口の 1 か所に集まり、どの env が要るかは入口を読めば分かります。テストでは、env を書き換えずに値を渡すだけで接続先を替えられます

### 採らなかった案

- **app が実装の class を選んで作る。** 実装を替えると、その実装を使う app をすべて直すことになります
- **package が env を読む。** どの env を読むかが package の中に散り、app の検証を通らない値でも繋がりえます。テストで接続先を替えるのに、env を書き換える必要があります
- **env を読まない・実装を export しない、を lint で止める。** package を足すたびに、その package の lint の設定も足すことになります

## 例外

決まりに揃えない package と、揃えないところは、ルートの [`CLAUDE.md`](../CLAUDE.md) の「packages/ の決まり」の 6 にあります。

| package | 理由 |
| --- | --- |
| otel | client を作るものではなく、プロセスに 1 つの SDK を起動するもの |
| redis・db | ライブラリの client をそのまま使い、差し替える前提の interface が無い。DB を替えるときは、app の repository の実装を足す |
| logger | どのファイルからも import して使うので、app の起動の処理で作って配れない。起動の処理より前に使われることもある |
| errors・eslint-config・typescript-config | 作るものが無い |
| package のコマンド（db の migrate など） | app と同じく入口。読むのは、そのコマンドの env を検証する 1 か所だけ |
