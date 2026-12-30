# 設計 — コメントをプロジェクト全体で見直す

前提: [1-research.md](1-research.md)

## 設計

### 方針

- コメントの書き方の決まりは `coding-style` skill にだけ置き、リポジトリの `CLAUDE.md` からは消す（要件 1〜3）。最初の PR で消し、その後の PR は skill の決まりで直す
- app・package ごとに、すべてのコメントを読む。1 つの PR の中で、書式（`/** */` → `//`）と中身（消す・短くする・移す）を一緒に直す。書式だけを先に変えると、後で消すコメントも一度書き換えることになり、同じ行の差分が 2 回出るため
- コードの動きは変えない。変えるのはコメントと、queue のテスト名と、D3 の範囲の名前だけ

### 書式

R1〜R3 の回答を入れた書式。`coding-style` skill の「コメントの書式」の表に、このリポジトリで当てはまる場所を足したもの。

| 置き場所 | 書式 | 今の数 |
|---|---|---|
| 関数の外の宣言（関数・class・メソッド・型とそのプロパティ・定数・`z.object` などのオブジェクトのプロパティ）の説明 | `/** */`。1 行の内容でも複数行形式（既存の JSDoc がすべてそうなので、skill の「既存に合わせる」に従う） | 890 |
| 関数の中で宣言する名前付き関数の説明（R1） | `/** */` | 84 |
| 関数の中の文・`if`・式・オブジェクトのプロパティの直前、空の関数の本体の中 | `//`。2 行以上は各行を `//` で始める | 239 |
| 関数の外で宣言でない場所（ファイルの直下の文・配列の要素・設定の関数の引数・メソッドのつなぎの途中）（R2） | `//` | 31 |
| JSX の中 | `{/* … */}`（D1） | 4 |
| api-schema のエンドポイントの区切り（R3） | `// GET /api/memo - メモ一覧取得` の 1 行 | 24 |
| lint の無効化（`/* eslint-disable no-console */`） | 今のまま | 5 |

### 中身の直し方

1 つずつ `coding-style` skill の「関数の説明コメント」と「コメントの判定」の表で決める。このリポジトリで多いものの扱いは次のとおり。

| 今のコメント | どうするか |
|---|---|
| 関数の説明に、理由・経緯・呼び出し元まで入っている（queue の `isTerminalJobFailure` など） | 説明は、何をするか・何を返すかの 1〜2 文にする。理由は対象の行の直前の `//` に移し、経緯と呼び出し元は消す |
| 関数の説明と同じ理由が、関数の中にもある | 対象の行の直前の 1 か所にだけ残す |
| 3 行以上・段落・太字・「前者」「後者」・ふだん使わない言葉（「終局」「1 オリジン」「0 オリジン」など） | 1〜2 文に書き直す。言葉は、コードの名前か、ふだん使う言葉にする（「もうリトライされない」「初回の実行で 0」） |
| 名前・型・直下のコードの言い換え（api-schema の「パスパラメータ `:id` を検証するスキーマ」、関数の中の「〜を取得する」など） | 消す。関数の説明が名前の言い換えだけのときは、消さずに、何を返すか・どの条件で返すかが分かる文に書き直す |
| interface の説明と同じ説明が、実装のメソッドにもある | 実装の側を消す。実装だけの挙動（「接続を持たないので、すぐに終わる」など）は実装に残す |
| ライブラリ・OS・ブラウザの挙動を述べている | 公式ドキュメントか `node_modules` の実装で確かめてから残す。確かめられなければ消す |
| コードと合っていない | 直すか消す |
| 名前を変えれば表せる挙動 | D3 の範囲なら名前を変えてコメントを消す。範囲の外なら、コメントで残す |
| 別の app にある同じ説明（web と admin の対になるファイル、api・cron・worker の `env.ts`） | D2 のとおり |

説明の無い名前付きの関数には、skill の「関数の説明コメント」に従って説明を足す。今、説明が無いのは、interface を実装したメソッド（api の repository の実装・`GoogleOAuthClient.getUserInfo`・events の `NoopEventTracker`）と、mobile の `scripts/reset-project.js` の `moveDirectories`。interface を実装したメソッドは、interface に説明があるので足さない（同じ説明を 2 か所に書かない）。

### 文書（PR 1）

| ファイル | 変えること |
|---|---|
| ルートの `CLAUDE.md` | 「関数とコメント」の最後の 2 つ（説明コメントの決まりと、`/** */` だけで書く決まり）を消し、節の名前を「関数」にする。「コーディング規約」の冒頭の太字の文を D4 のとおり直す |
| `domain/api-schema/CLAUDE.md` | 「コメントルール」の節を消す。「値の集合（enum）は `@repo/domain` から作る」のコード例の `/** 会員種別のスキーマ */` は名前の言い換えなので消す |
| `apps/cron/CLAUDE.md` | 「コメント」の項目を消す。service の項目が指す「関数とコメント」を「関数」に直す |
| ルートの `README.md` | 「コーディング規約」の「命名・コメント・関数の書き方など、lint で強制できない規約は CLAUDE.md の「コーディング規約」にまとめています」から「コメント・」を外す。`CLAUDE.md` からコメントの決まりを消すと、この文が合わなくなるため |
| `domain/api-schema/README.md` | `CLAUDE.md` を指す案内の「スキーマの命名・ファイルの分け方・コメントの形・Zod で検証する範囲」から「コメントの形・」を外す（PR 1 のセルフレビューで見つけて足した） |

### queue（PR 2）

| 場所 | 直した後 |
|---|---|
| `isTerminalJobFailure` | issue の例のとおり（下のコード例） |
| `startBullMQWorker` の説明 | 「…ジョブの失敗（もうリトライされない失敗は error、まだリトライされる失敗は warn）・完了をログに出す。」 |
| `worker.on("failed", …)` の直前 | `// まだリトライされる失敗は warn、もうリトライされない失敗だけを error にして、アラートの対象を絞る`。最終失敗したジョブを `removeOnFail` の期間だけ再投入できることは、`docs/tech-stack/bullmq.md` の設定の表に書いてあるので消す |
| `JobMessage` の `attemptsMade` の説明 | 「これまでに失敗した回数。初回の実行で 0」 |
| `packages/queue/test/is-terminal-job-failure.test.ts` | テスト名から「終局」を外し、戻り値で書く（下の表）。最後のテストの前のコメントは `// failed イベントで job が取れないと、attemptsMade は 0 になる` にする |
| `docs/tech-stack/bullmq.md` | 「終局」を「もうリトライされない失敗」に、「1 オリジン」を「失敗した回を数えた後の値（初回の失敗で 1）」にする |
| そのほかのコメント | ほかの package と同じく、すべて読んで直す |

| 今のテスト名 | 直した後 |
|---|---|
| 試行を使い切っていなければ終局ではない | 試行が残っていれば false |
| 試行を使い切ったら終局 | 試行を使い切ったら true |
| UnrecoverableError は初回失敗でも終局 | UnrecoverableError なら初回の失敗でも true |
| 最終試行の 1 つ前は終局ではない | 最後の試行の 1 つ前の失敗なら false |
| attempts が 1 なら初回失敗が終局 | attempts が 1 なら初回の失敗で true |
| attemptsMade が 0 なら終局ではない | attemptsMade が 0 なら false |

<details><summary>コード例</summary>

```ts
/**
 * 失敗したジョブが、もうリトライされないかを返す。試行回数を使い切ったか、UnrecoverableError で失敗したときに true
 */
const isTerminalJobFailure = (params: {
  attemptsMade: number
  error: Error
  maxAttempts: number
}): boolean =>
  // failed イベントの attemptsMade は、失敗した回を数えた後の値
  params.attemptsMade >= params.maxAttempts
  // UnrecoverableError は、試行回数が残っていてもリトライされない
  || params.error instanceof UnrecoverableError
```

</details>

### 観点

| 観点 | 内容 |
|---|---|
| 画面 | 対象外（コメントを変えるだけで、表示は変わらない。D3 で名前を変えるときも、表示は変えない） |
| API | 対象外（同上） |
| テーブル | 対象外 |
| 処理の流れ | 対象外（コードの動きは変えない） |
| 自動リトライ | 対象外 |
| 冪等性 | 対象外 |
| 同時実行 | 対象外 |
| 権限 | 対象外 |
| 失敗したとき | 対象外 |
| 既存データの移行 | 対象外 |
| ログと監視 | 対象外。ログの文言（`[queue] job failed permanently` など）は変えない |
| リリースと戻し方 | PR ごとに revert できる。デプロイしても動きは変わらない |
| テスト | 下の「テスト」 |

### テスト

- PR ごとに、その app・package の `pnpm lint`・`pnpm build`（型チェック）・`pnpm test` を通す。テストの数と結果は変わらない（queue はテスト名だけが変わる）
- PR ごとに、下のスクリプトで、その app・package に「関数の中の文・式の直前の `/** */`」と「関数の外で宣言でない場所の `/** */`」が残っていないこと（何も出ないこと）を確かめる。リポジトリのルートで、ファイルの一覧を標準入力に渡して動かす
  - 例: `git ls-files -- 'packages/queue/*' | grep -E '\.(ts|tsx|js|mjs|cjs)$' | node <scratchpad>/check-comments.js`
  - 今の main（`15654023`）では全体で 274 か所出る
- D3 で名前を変えた PR は、変えた名前を使う画面・API を手で開いて、前と同じに動くことを確かめる（web・admin は Playwright で画面を開く）
- 最後の PR の後に、全体で上のスクリプトが何も出さないことと、`git grep -n -e 終局 -e '[01] オリジン'` が何も出さないことを確かめる

<details><summary>確かめるスクリプト（check-comments.js）</summary>

```js
const fs = require("fs")
const path = require("path")
const ts = require(path.resolve("node_modules/typescript"))

const isFunctionLike = (node) =>
  ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)
  || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)
  || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)

const isNamedFunctionStatement = (node) =>
  ts.isFunctionDeclaration(node)
  || (ts.isVariableStatement(node) && node.declarationList.declarations.some((d) =>
    d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)
      || (ts.isCallExpression(d.initializer) && d.initializer.expression.getText() === "useCallback"))))

const isDeclarationOutsideFunction = (node) =>
  ts.isVariableStatement(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)
  || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node) || ts.isEnumMember(node)
  || ts.isPropertySignature(node) || ts.isMethodSignature(node) || ts.isPropertyDeclaration(node)
  || ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node) || isFunctionLike(node)

const files = fs.readFileSync(0, "utf8").split("\n").filter(Boolean)
for (const file of files) {
  const text = fs.readFileSync(file, "utf8")
  const kind = /\.(t|j)sx$/.test(file) ? ts.ScriptKind.TSX : (/\.(m|c)?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS)
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
  const starts = new Set()
  const collectComments = (node) => {
    for (const range of ts.getLeadingCommentRanges(text, node.pos) || []) starts.add(range.pos)
    for (const range of ts.getLeadingCommentRanges(text, node.end) || []) starts.add(range.pos)
    ts.forEachChild(node, collectComments)
  }
  collectComments(sourceFile)
  for (const match of text.matchAll(/\{\s*\/\*\*/g)) starts.add(match.index + match[0].indexOf("/**"))
  for (const start of starts) {
    if (!text.startsWith("/**", start) || text.startsWith("/**/", start)) continue
    const end = text.indexOf("*/", start) + 2
    let node = sourceFile
    let insideFunction = false
    let owner = null
    for (;;) {
      let next = null
      ts.forEachChild(node, (child) => { if (!next && child.pos <= start && start < child.end) next = child })
      if (!next) break
      if (isFunctionLike(node) && next === node.body) insideFunction = true
      if (end <= next.getStart(sourceFile)) { owner = next; break }
      node = next
    }
    const allowed = owner && (insideFunction ? isNamedFunctionStatement(owner) : isDeclarationOutsideFunction(owner))
    if (!allowed) {
      const line = sourceFile.getLineAndCharacterOfPosition(start).line + 1
      console.log(`${file}:${line} ${owner ? ts.SyntaxKind[owner.kind] : "(式の途中・ブロックの終わり・JSX)"}`)
    }
  }
}
```

</details>

### やらないこと

| やらないこと | 理由 | 着手するきっかけ |
|---|---|---|
| コメントの書式を見る lint のルールを足す | issue で足さないと決めた | 関数の中の `/** */` がまた増えたら |
| `infra/terraform`・`scripts/`・`docs/`（`docs/tech-stack/bullmq.md` を除く）のコメントと文書を見直す | issue の対象の外 | 同じ見直しを頼まれたら |
| interface を実装したメソッドに説明を足す | interface に説明があり、足すと同じ説明が 2 か所になる | interface の無いメソッドで説明が無いものが見つかったら、その PR で足す |
| constructor に説明を足す | 名前の付いた関数ではなく、何を受け取るかは引数の型で分かる | — |
| コードの動きを変える直し（コメントを読んで見つけた不具合など） | コメントの見直しの PR に動きの変更を混ぜると、レビューで見落とす | 見つけたら issue にして、別の PR で直す |

## PR の分け方

| PR | 作るもの | 前提の PR |
|---|---|---|
| 1 | 文書: ルート・api-schema・cron の `CLAUDE.md` からコメントの決まりを消し、ルートの `README.md` の 1 文を直す | — |
| 2 | queue: issue の例の直し、テスト名、`docs/tech-stack/bullmq.md`、ほかのコメント | 1 |
| 3 | data-warehouse | 1 |
| 4 | db | 1 |
| 5 | errors | 1 |
| 6 | eslint-config | 1 |
| 7 | events | 1 |
| 8 | logger | 1 |
| 9 | otel | 1 |
| 10 | redis | 1 |
| 11 | storage | 1 |
| 12 | domain/core | 1 |
| 13 | domain/api-schema（区切りを 1 行にする〈R3〉を含む） | 1 |
| 14 | api | 1 |
| 15 | worker | 1 |
| 16 | cron | 1 |
| 17 | web | 1 |
| 18 | admin（デモのほか） | 1 |
| 19 | admin（デモ） | 1 |
| 20 | mobile | 1 |

- 3〜20 は互いに依らないので、どの順でもよい。D2 の対になるファイル（web と admin、api・cron・worker の `env.ts`）は、先に出した PR の直し方に後の PR を揃える
- README のコード例は、その README がある app・package の PR で直す（D5）。domain/core 7・api-schema 5・db 2・errors 1・eslint-config 1・events 3・redis 2 の 21 か所

## 質問

### D1 — JSX の中のコメントをどう書くか

admin の 4 か所（サインイン画面・ユーザーの表・アバター・表のポップオーバー）は、JSX の中に `{/** … */}` で書いている。JSX の中では `//` をそのまま書けない（`{// …` と書くと、閉じの `}` を次の行に置く必要がある）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `{/* … */}` にする **（推奨）** | JSX のコメントのふつうの書き方。JSDoc ではないことが見て分かる | 「関数の中は `//`」の例外になる |
| b | `{/** … */}` のまま | 直す手間が無い | 宣言の説明でないのに JSDoc の形になり、ほかの場所の決まりと合わない |
| c | JSX の外（`return` の前など）に `//` で移す | 関数の中は `//` に揃う | 説明したい要素から離れ、どの要素の話かが読みにくくなる。表の列の定義の中のように、移す先が無い場所がある |

> **推奨は a。** JSX の中で `//` が使えないのは書き方の制約で、JSDoc（`/** */`）にする理由も無いため。

**回答**: a（2026-12-30）

### D2 — 別の app にある同じ説明をどうするか

web と admin は互いを import できず、同じ処理をするファイル（サインアウトの Route Handler・`api-client.ts`・`proxy.ts`・`env.ts` など）に同じ説明と理由が 16 種類ずつある。api・cron・worker の `env.ts` にも、`SERVICE_VERSION`・`TELEMETRY_LOG_LEVEL` の同じ説明が 3 か所ずつある。skill は「同じ理由は定義の側の 1 か所に」としているが、どちらにも定義の側が無い。ルートの `CLAUDE.md` は「`apps/{app}/src/env.ts` 単独で env 仕様が完結するようにする」としている。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | それぞれの app に残し、文を揃える **（推奨）** | どの app のファイルも単独で読める。`env.ts` の決まりと合う | 直すときに 2〜3 か所を同時に直す必要がある |
| b | 片方の app にだけ残し、もう片方は消す | 説明が 1 か所になる | 消した側は理由が分からなくなる。どちらに残すかの基準が無い |
| c | 共通の README（`docs/auth.md` など）に移し、コードからは消す | 説明が 1 か所になる | コードを読むときに README を開く必要がある。README に実装の細部を書かない決まりと合わない |

> **推奨は a。** web と admin、api・cron・worker は別の app で、ルートの `CLAUDE.md` が `env.ts` を app ごとに完結させると決めているため。

**回答**: a（2026-12-30）

### D3 — コメントの代わりに名前を変えるのを、どこまでにするか

skill は「名前に出ていない挙動は、名前を変えて表せるなら名前を変える」としている。export している名前を変えると、ほかの app・package にも差分が出て、PR を app・package ごとに分けられなくなる。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | ファイルの中だけで使う名前（export していない関数・変数）に限る **（推奨）** | 差分がその app・package の中で閉じる。PR の分け方が崩れない | export している名前は、分かりにくくてもコメントで補うことになる |
| b | export している名前も変える | 名前で表せるものは全部名前になる | ほかの app・package にも差分が出て、PR の間に順番ができる |
| c | 名前は変えない | 差分がコメントだけになり、動きが変わらないことをレビューしやすい | skill の「名前を変える」に従えない |

> **推奨は a。** issue の「app・package ごとに PR を分ける」を保ちつつ、ファイルの中で済むものは skill に従えるため。export している名前で変えたいものが見つかったら、issue にして別に直す。

**回答**: a（2026-12-30）

### D4 — `CLAUDE.md` に、コメントの書き方の置き場所を書くか

ルートの `CLAUDE.md` の「コーディング規約」の冒頭は「コミットの前に `coding-style` skill で lint が見ない規約（以下）を差分に対して見直す」と書いている。コメントの決まりを消すと、「以下」にコメントが含まれなくなる。`coding-style` skill はユーザーの skill で、リポジトリには無い。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 冒頭の文を「lint が見ない規約（以下の決まりと、コメントの書き方）」にする **（推奨）** | 決まりは書かずに、コメントの書き方を skill で見ることだけが分かる | skill を持っていない人には、どう書くかは分からない（今の「ほかのコメントは skill」と同じ） |
| b | 何も書かない | `CLAUDE.md` からコメントの話が無くなる | コメントの書き方を skill で見直すことが、`CLAUDE.md` から読めなくなる |

> **推奨は a。** 決まりを二重にしないという issue の目的を保ちながら、どこを見ればよいかは残せるため。

**回答**: a（2026-12-30）

### D5 — README・`CLAUDE.md` のコード例の中のコメントも直すか

app・package の README のコード例に、`/** */` で書いたコメントが 21 か所ある（`domain/core/README.md` のファイル名の見出し、`packages/events/README.md` の関数の中のコメントなど）。初めは 18 か所と書いたが、回答の後に数え直し、字下げした行の 3 か所（api-schema 2・errors 1）を足した。`//` が使えなかったための書き方で、関数の中のものもある。`docs/tech-stack/drizzle.md` にも 2 か所ある。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | その README がある app・package の PR で、コードと同じ書式に直す（`docs/` の文書は直さない） **（推奨）** | README の例とコードの書き方が揃う。例を写したときに古い書式が戻らない | PR の差分に README が入る |
| b | 直さない | issue の対象（コードのコメント）に絞れる | README の例だけ `/** */` のまま残り、写すと関数の中に `/** */` が戻る |

> **推奨は a。** README の例はそのまま写されることが多く、古い書式が戻るのを防げるため。`docs/` は issue の対象の外なので外す。

**回答**: a（2026-12-30）

### D6 — PR の分け方はこれでよいか

上の「PR の分け方」の 20 個。issue のとおり app・package ごとに分け、admin だけはコメントが 400 か所と多いので、デモとそれ以外の 2 つに分けた。コメントの少ない package（redis 2 か所・domain/core 8 か所・errors 13 か所）も 1 つずつにしている。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 上の 20 個 **（推奨）** | issue のとおり。1 つの PR のレビューが 1 つの app・package で済む | PR の数が多い |
| b | redis・domain/core・errors を 1 つにまとめた 18 個 | 小さい PR が減る | issue の「app・package ごと」から外れる |
| c | admin を 1 つにまとめた 19 個 | admin の PR が 1 つで済む | 1 つの PR でコメント 400 か所を見ることになる |

> **推奨は a。** issue の分け方に従い、admin だけはレビューの量を見て分けた。

**回答**: a（2026-12-30）
