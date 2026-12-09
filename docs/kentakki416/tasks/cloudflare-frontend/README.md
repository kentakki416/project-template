# フロントエンドを Cloudflare Workers に移す（cloudflare-frontend）

フロントエンド（`apps/web`、`apps/admin`）のデプロイ先を Vercel から Cloudflare Workers に移す。目的は費用で、Vercel Pro はデプロイできるメンバー 1 人あたり月 $20 かかり、転送量が 1TB を超えると 1GB あたり $0.15 かかる。Workers Paid はアカウントあたり月 $5 で人数に依らず、転送量にも課金しない。Next.js は OpenNext の Cloudflare 用アダプタ（`@opennextjs/cloudflare`）で Workers 上で動かす。

Workers に独自ドメインを付けられるのは、ネームサーバーが Cloudflare にあるドメインだけである。そのため、本番ドメインの DNS も Route 53 から Cloudflare に移す。api・worker・cron・DB は AWS のまま変えない。

**未決事項**: `judge-yourself.md` の Q1〜Q4 が回答待ち。この README は推奨案で書いてあり、回答で変わる箇所には「⏸ Q1」のように印を付けている。

このドキュメントは **仕様（What）** と **設計（How）** を分けて記述する：

- **仕様**：移行の範囲、利用者から見て変わらないこと、移行中の停止、費用
- **設計**：Next.js を Workers で動かす方法、環境変数、Worker の分け方、DNS の移し方、ドメインの付け替え、デプロイ

## 関連 spec

- [`../minimal-deploy/README.md`](../minimal-deploy/README.md) — `env/min` の `api.<domain>`（API Gateway）のレコードと ACM の検証レコードも、Cloudflare に移す対象になる
- [`../admin-template/README.md`](../admin-template/README.md) — admin の認証（Google OAuth・cookie）。admin を移すと、Google の OAuth クライアントに admin の新しいホストの redirect URI を足す
- [`../web-proxy-refresh/TODO.md`](../web-proxy-refresh/TODO.md) — `proxy.ts` での token の更新。Workers で正しく動くかを確かめる対象

## 目次

- [仕様](#仕様)
  - [移行の範囲](#移行の範囲)
  - [利用者から見て変わらないこと](#利用者から見て変わらないこと)
  - [移行中の停止](#移行中の停止)
  - [費用](#費用)
  - [スコープ外](#スコープ外)
- [設計](#設計)
  - [全体構成](#全体構成)
  - [Next.js を Workers で動かす（OpenNext）](#nextjs-を-workers-で動かすopennext)
  - [環境変数](#環境変数)
  - [Worker の分け方とドメイン](#worker-の分け方とドメイン)
  - [DNS を Cloudflare に移す](#dns-を-cloudflare-に移す)
  - [ドメインを Vercel から Workers に付け替える](#ドメインを-vercel-から-workers-に付け替える)
  - [デプロイ](#デプロイ)
  - [リスクと実装時の確認事項](#リスクと実装時の確認事項)
- [必要な画面](#必要な画面)
- [必要な API](#必要な-api)
- [必要な DB 設計](#必要な-db-設計)
- [フロー図](#フロー図)
- [実装ステップ](#実装ステップ)

---

## 仕様

### 移行の範囲

| 対象 | 今 | 移行後 |
| --- | --- | --- |
| web（prd） | Vercel、`<domain>` | Workers、`<domain>`（URL は変わらない） |
| web（dev） | Vercel、`*.vercel.app` | Workers、`dev.<domain>` |
| admin（prd / dev） | 手順書に置き場所の記載が無い | Workers、`admin.<domain>` / `admin.dev.<domain>`（⏸ Q3） |
| DNS | Route 53 | Cloudflare（ドメインの登録は Route 53 Domains のまま）（⏸ Q1） |
| api・worker・cron・DB・Redis・ClickHouse | AWS など | 変わらない |

- dev の web は、api の `api.dev.<domain>` に合わせて `dev.<domain>` で公開する（Vercel の `*.vercel.app` はやめる）

### 利用者から見て変わらないこと

- **本番の URL（`<domain>`）・画面・認証の流れ（Google OAuth → cookie）は変わらない**
- **ログイン中のユーザーはログアウトされない。** 認証の cookie はフロントのホスト（`<domain>`）に付いていて、ホストが変わらないため
- api の URL（`api.<domain>`）も変わらない

### 移行中の停止

- **NS の切り替えでは止まらない。** Route 53 と同じ内容のレコードを Cloudflare に先に作ってから NS を切り替え、反映されるまでの間は両方が同じ答えを返すようにする
- **本番のドメインを Vercel から Workers に付け替える瞬間に、短い切り替え時間が出ることがある。** Cloudflare の手順では、Workers の Custom Domain を付けると既存の Vercel 向けのレコードが置き換わる。付け替える前に、確認できることはすべて dev で確かめておく（[後述](#ドメインを-vercel-から-workers-に付け替える)）

### 費用

2026 年 12 月時点の公式の料金。

| | Vercel Pro（今） | Cloudflare（移行後） |
| --- | --- | --- |
| 基本料金 | 月 $20。デプロイできるメンバー 1 人分と、$20 分の利用クレジットを含む。メンバーを 1 人足すごとに月 $20 | Workers Paid が月 $5（アカウント単位。人数でも Worker の数でも増えない） |
| リクエスト | 月 1,000 万まで込み。超えた分は 100 万あたり $2 | 月 1,000 万まで込み。超えた分は 100 万あたり $0.30。静的ファイルへのリクエストは無料 |
| サーバの処理 | Active CPU 1 時間 $0.128〜、メモリ、呼び出し回数 | CPU 時間 月 3,000 万 ms まで込み。超えた分は 100 万 ms あたり $0.02。api の応答を待つ時間には課金しない |
| 転送量 | 月 1TB まで込み。超えた分は 1GB あたり $0.15 | 無料 |
| DNS | Route 53（hosted zone 月 $0.50 + クエリ課金） | 無料 |
| 画像の最適化 | Vercel の Image Optimization（使った分） | Cloudflare Images。月 5,000 種類の変換まで無料（超えると新しい変換がエラーになるが、課金はされない） |

- Workers の無料プランは 1 回の処理の CPU 時間が 10ms までで、SSR がそれを超えやすいため、有料プラン（$5）を前提にする
- トラフィックが少ないうちの差は「月 $20 × デプロイできるメンバーの人数」から「月 $5」への差になる。転送量が多くなると、さらに差が開く

### スコープ外

- **api を Cloudflare の proxy に通すこと**（WAF・キャッシュ・DDoS 対策）。api のレコードは DNS だけを Cloudflare で答え（proxy を通さない）、今と同じく ALB / API Gateway に直接つなぐ
- **admin を Cloudflare Access で守ること**
- **Next.js のキャッシュ（ISR・`use cache`）を R2 に置くこと。** 今のコードは使っていない
- **ドメインの登録を Cloudflare Registrar に移すこと**（⏸ Q1 で b を選んだ場合は範囲に入る）

---

## 設計

### 全体構成

```mermaid
flowchart LR
    subgraph before["今"]
        direction LR
        B_U[ブラウザ] --> B_R53[Route 53]
        B_R53 -->|"&lt;domain&gt;"| B_V[Vercel<br/>web]
        B_R53 -->|"api.&lt;domain&gt;"| B_ALB[ALB / API Gateway<br/>api]
        B_V -->|"API_URL"| B_ALB
    end

    subgraph after["移行後"]
        direction LR
        A_U[ブラウザ] --> A_CF[Cloudflare DNS]
        A_CF -->|"&lt;domain&gt;<br/>admin.&lt;domain&gt;"| A_W[Workers<br/>web / admin]
        A_CF -->|"api.&lt;domain&gt;<br/>（proxy なし）"| A_ALB[ALB / API Gateway<br/>api]
        A_W -->|"API_URL"| A_ALB
    end
```

### Next.js を Workers で動かす（OpenNext）

- **`@opennextjs/cloudflare` が `next build` の出力を、Worker（`.open-next/worker.js`）と静的ファイル（`.open-next/assets`）に変換する。** Next.js 16 はすべての minor に対応している。静的ファイルは Workers の assets から配信し、リクエストは無料
- app ごとに `wrangler.jsonc`（Worker の設定）と `open-next.config.ts`（OpenNext の設定）を置く。`compatibility_flags` に `nodejs_compat` を入れ、`compatibility_date` を 2025-04-01 以降にする（この日付以降は、Worker の vars と secret が `process.env` に入る）
- web と admin が使っている Next.js の機能と、OpenNext の対応:

| 機能 | 使っている場所 | OpenNext の対応 |
| --- | --- | --- |
| `proxy.ts`（Node.js で動く middleware） | web・admin の認証ガードと token の更新 | **`@opennextjs/cloudflare` 1.20.3 から試験的な対応。** いちばん大きいリスク（[後述](#リスクと実装時の確認事項)） |
| Server Actions・`revalidatePath` | web の memos、admin の通知 | 対応。どの画面も cookie を読んで描画する動的な画面なので、incremental cache（R2）は置かない |
| Route Handlers | callback・signout・events | 対応 |
| `next/image` | admin（avatar・エラー画面など） | `IMAGES` binding（Cloudflare Images）で対応 |
| Turbopack と svgr の loader（admin の `next.config.ts`） | admin | Turbopack には対応。svgr の loader が通るかはビルドで確かめる |

- **今の `build` スクリプトは dotenvx で `.env.local` を読むため、CI では使えない**（Vercel でも Build Command を上書きして避けている）。Workers 用には `.env.local` を読まずに OpenNext でビルドするスクリプトを別に足す
- ローカルの開発（`pnpm dev`）は今のまま `next dev` を使う。Workers の実行環境での確認は、OpenNext の preview（手元で wrangler の dev を動かす）で行う

### 環境変数

web・admin の `src/env.ts` が読む値を、ビルド時に埋め込むものと実行時に読むものに分ける。

| 変数 | いつ読むか | 置き場所 |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | ビルド時（クライアントのコードに埋め込まれる） | ビルドの環境変数（⏸ Q4。Workers Builds ならビルド変数、GitHub Actions なら workflow の env） |
| `API_URL` | 実行時 | `wrangler.jsonc` の環境ごとの `vars` |
| `GOOGLE_CLIENT_ID` | 実行時 | `wrangler.jsonc` の環境ごとの `vars` |
| `NODE_ENV` | ビルド時 | `next build` が `production` にする |

- web・admin には secret が無い（OAuth の client secret は api だけが持つ）ので、実行時の値はすべて `wrangler.jsonc` に書いてリポジトリに残す
- `src/env.ts` は検証に失敗すると `process.exit(1)` する。**Workers での `process.exit` の挙動は確かめていない。** step1 で確かめ、動かなければ mobile と同じく throw にして、ルートの `CLAUDE.md` の env の検証の説明も直す

### Worker の分け方とドメイン

- **Worker は app と環境ごとに分ける。** `wrangler.jsonc` の環境（`env.dev` / `env.prd`）を使い、1 つの app から dev 用と prd 用の 2 つの Worker を作る

| Worker | ホスト | 呼ぶ api |
| --- | --- | --- |
| web の prd | `<domain>` | `https://api.<domain>` |
| web の dev | `dev.<domain>` | `https://api.dev.<domain>` |
| admin の prd（⏸ Q3） | `admin.<domain>` | `https://api.<domain>` |
| admin の dev（⏸ Q3） | `admin.dev.<domain>` | `https://api.dev.<domain>` |

- ホストは `wrangler.jsonc` の `routes` に `custom_domain: true` で書く。deploy すると、Cloudflare が DNS のレコードと証明書を作る。**フロントのレコードは Terraform では持たない**（持つと wrangler と Terraform の両方が同じレコードを書き換える）
- ホストが変わる環境（web の dev、admin）は、Google の OAuth クライアントに `https://<ホスト>/api/auth/callback/google` を redirect URI として足す。web の dev は api の `FRONTEND_URL`（CORS の origin）も `https://dev.<domain>` に変える（`seed-secrets.sh dev`）

### DNS を Cloudflare に移す

**ドメインの登録は Route 53 Domains のまま、ネームサーバーだけを Cloudflare に向ける**（⏸ Q1）。Cloudflare の zone は Route 53 の hosted zone と同じく Terraform の管理外にし、Cloudflare の画面で作る。Terraform は data source で参照する。

| レコード | 今（Route 53） | 移行後（Cloudflare） | 誰が作るか |
| --- | --- | --- | --- |
| `<domain>`（web の prd） | A `76.76.21.21`（Vercel） | Workers の Custom Domain | wrangler（deploy 時） |
| `www.<domain>`（作っている場合だけ） | CNAME `cname.vercel-dns.com` | Redirect Rules で `<domain>` に 301 | Cloudflare の画面 |
| `api.<domain>`（prd） | ALB への ALIAS | ALB の DNS 名への CNAME（proxy なし） | Terraform（⏸ Q2） |
| `api.dev.<domain>` | ALB への ALIAS | ALB の DNS 名への CNAME（proxy なし） | Terraform（⏸ Q2） |
| `api.<domain>`（min の場合） | API Gateway への ALIAS | API Gateway の target domain への CNAME（proxy なし） | Terraform（⏸ Q2） |
| ACM の検証（`_xxx.<domain>` の CNAME） | CNAME | 同じ CNAME（proxy なし） | Terraform（⏸ Q2） |
| プロジェクトで足したもの（MX など） | - | 同じ内容 | Cloudflare の画面 |

- **api のレコードは proxy を通さない。** 通すと、TLS を Cloudflare で終端する・ALB から見た接続元が Cloudflare になる（`trust proxy` で取るクライアントの IP が Cloudflare の IP になり、IP 単位のレート制限が効かなくなる）・応答を 100 秒で打ち切る、と api から見える挙動が変わるため
- **ACM の検証レコードは消さない。** ACM は証明書の自動更新でもこのレコードを見るので、消すと更新に失敗する
- **Route 53 には ALIAS があるが、Cloudflare には無い。** zone を作ると Cloudflare が既存のレコードを読み取るが、ALIAS がそのときの IP の A レコードとして入ることがある。ALB の IP は変わるので、読み取った結果を確かめて CNAME に直す
- **Terraform は 2 段階で切り替える。** いきなり `aws_route53_record` を消すと、NS を切り替える前に Route 53 からレコードが消えて api に届かなくなる
  1. Cloudflare にレコードを作る（Route 53 のレコードは残す）→ NS を切り替える
  2. 反映を待ってから（48 時間以上）、Route 53 のレコードと `data "aws_route53_zone"` を Terraform から外し、hosted zone を手で消す
- NS の切り替えは `aws route53domains update-domain-nameservers` で、Cloudflare が割り当てた 2 つのネームサーバーに変える。`.com` などの NS の TTL は登録機関が決めていて短くできないため、反映までの間は Route 53 と Cloudflare の両方が同じ答えを返すようにしておく

### ドメインを Vercel から Workers に付け替える

**dev で認証まで確かめてから、prd のドメインを付け替える。** prd のビルドには `NEXT_PUBLIC_APP_URL=https://<domain>` が埋め込まれていて、OAuth の redirect URI もそのホストになる。そのため、本番のドメインを付ける前の `*.workers.dev` の URL では、画面は開けてもログインを試せない。

1. **dev**: `dev.<domain>`（admin は `admin.dev.<domain>`）は新しいホストなので、Vercel と競合しない。Worker を deploy し、ログイン → access token の期限切れ（15 分）を待って画面を開く → `proxy.ts` が token を更新して cookie を書き換えるところまで確かめる
2. **prd**: Worker を Custom Domain なしで deploy し、`*.workers.dev` の URL で画面が描画されるかを確かめる。次に `<domain>` を Custom Domain として付け、Vercel 向けの A レコードを置き換える。付けた後、すぐにログインと主要な画面を確かめる
3. **戻し方**: Custom Domain を外し、A `76.76.21.21` を戻す。確かめ終わるまで Vercel のプロジェクトとドメインの設定は消さない
4. **Vercel の解約**: 1 週間ほど問題が無ければ、Vercel のプロジェクトを消して Pro を解約する

### デプロイ

**Cloudflare の Git 連携（Workers Builds）で、Vercel と同じく push で deploy する**（⏸ Q4）。

| | prd の Worker | dev の Worker |
| --- | --- | --- |
| 本番として deploy するブランチ | `main` | `main` |
| ほかのブランチ | deploy しない | プレビューを作る（`*.workers.dev` の URL） |
| ビルド変数 `NEXT_PUBLIC_APP_URL` | `https://<domain>` | `https://dev.<domain>` |

- **プレビューは dev の Worker だけで作る。** prd の Worker で作ると prd の設定（`API_URL`）で動き、レビュー中のコードが本番の api を呼ぶ
- Root directory は app のディレクトリにし、ビルドのコマンドで先に `@repo/api-schema` をビルドする（Vercel の Build Command と同じ理由。`next build` は依存の `@repo/*` をビルドしない）
- ビルドのきっかけになるパス（build watch paths）を、その app と `packages/schema` に絞る。web だけを変えた push で admin をビルドしない
- 今の Vercel と同じく、フロントは `main` に入れたら自動で出る。api は workflow_dispatch で出すので、api の変更が要るフロントの変更は、api を先に deploy してから `main` に入れる（今と同じ運用）

### リスクと実装時の確認事項

| リスク | 確認方法 | だめだった場合 |
| --- | --- | --- |
| `proxy.ts`（Node.js の middleware）の対応が試験的で、token の更新や cookie の書き換えが正しく動かない | step1 の preview と dev の Worker で、access token の期限切れの後に画面を開き、更新後の cookie が付くことと、その画面の Server Component が新しい token で api を呼べることを確かめる | OpenNext に報告し、直るまで prd の付け替えを止めて Vercel のまま運用する |
| `src/env.ts` の `process.exit(1)` が Workers で動かず、env が欠けていても起動してしまう | step1 で `API_URL` を不正な値にして preview を起動する | throw にする |
| Worker のサイズが上限（有料プランで圧縮後 10MB）を超える。admin は apexcharts・fullcalendar・jvectormap などの依存が大きい | step1・step2 で `wrangler deploy --dry-run` のサイズを見る | admin のデモ（`/demo`）の依存を減らす |
| admin の svgr の loader が OpenNext のビルドで通らない | step2 のビルド | `next build --webpack` でビルドする |
| Cloudflare が読み取った DNS レコードに抜けや誤り（ALIAS の IP 化）がある | NS を切り替える前に、Route 53 と Cloudflare のネームサーバーに `dig` で同じ名前を聞き、答えを突き合わせる | NS を Route 53 に戻す（Route 53 の hosted zone は 48 時間以上残しておく） |
| NS を切り替えた後に ACM の証明書を更新できない | 切り替えた後に、ACM の証明書の検証の状態が「成功」のままかを見る | Cloudflare の検証 CNAME を直す |

---

## 必要な画面

なし（画面の変更は無い）。

## 必要な API

なし（api は変えない。web の dev のホストが変わるので、api の `FRONTEND_URL` の値だけを変える）。

## 必要な DB 設計

なし（スキーマは変えない）。

## フロー図

### 移行の順番

```mermaid
flowchart TD
    S1[web・admin を OpenNext で<br/>ビルドできるようにする] --> S2[Cloudflare に zone を作る<br/>（NS はまだ Route 53）]
    S2 --> S3[Terraform で api・ACM の<br/>レコードを Cloudflare にも作る]
    S3 --> S4[dig で Route 53 と<br/>Cloudflare の答えを突き合わせる]
    S4 --> S5[NS を Cloudflare に切り替える]
    S5 --> S6[dev の Worker を deploy して<br/>認証まで確かめる]
    S6 --> S7[prd のドメインを<br/>Vercel から Workers に付け替える]
    S7 --> S8[48 時間以上待って<br/>Route 53 のレコードと zone を消す]
    S7 --> S9[1 週間ほど様子を見て<br/>Vercel を解約する]
```

### 移行後のリクエスト（token の更新がある場合）

```mermaid
sequenceDiagram
    participant B as ブラウザ
    participant CF as Cloudflare DNS
    participant W as Worker（web）
    participant API as api（ALB）

    B->>CF: <domain> を引く
    CF-->>B: Worker のアドレス
    B->>W: GET /（cookie: access token の期限切れ + refresh token）
    Note over W: proxy.ts が更新の要否を判定
    W->>API: POST /api/auth/refresh（API_URL）
    API-->>W: 新しい access / refresh token
    Note over W: レスポンスとリクエストの<br/>両方の cookie を書き換える
    W->>API: Server Component が新しい token で api を呼ぶ
    API-->>W: データ
    W-->>B: HTML + Set-Cookie
```

---

## 実装ステップ

1 step = 1 PR を想定（step4・step5 は PR を伴わない作業の手順）。step1・step2 はアプリの変更だけで、**マージしても Vercel の本番は何も変わらない。** step の手順書は、`judge-yourself.md` の回答を受けてから書く。

| step | 内容 | 判断待ち |
| --- | --- | --- |
| step1-web-opennext | web に `@opennextjs/cloudflare`・`wrangler.jsonc`・`open-next.config.ts`・ビルドのスクリプトを足し、手元の preview で認証まで動かす | - |
| step2-admin-opennext | admin も同じようにする（`IMAGES` binding、svgr、Worker のサイズ） | Q3 |
| step3-infra-dns | Terraform で api と ACM のレコードを Cloudflare にも作る（Route 53 のレコードは残す）。CI に Cloudflare の API token を渡す | Q1・Q2 |
| step4-ops-dns-cutover | Cloudflare に zone を作り、レコードを突き合わせて NS を切り替える手順 | Q1 |
| step5-ops-workers-deploy | Workers とデプロイの設定を作り、dev で確かめてから prd のドメインを付け替える手順 | Q4 |
| step6-cleanup | Route 53 のレコードを Terraform から外し、手順書（`docs/onboarding/deploy-prd.md`・`docs/setup/infra.md`・`infra/README.md`・`scripts/README.md`）を Cloudflare の手順に直し、Vercel を解約する | - |
