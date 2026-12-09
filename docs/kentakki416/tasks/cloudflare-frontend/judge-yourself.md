# judge-yourself.md

**回答があるまで、下記に関わる設計・ドキュメント・コードは fix しない。**

- 対象: 設計書 `docs/kentakki416/tasks/cloudflare-frontend/README.md`（推奨案で書いてあり、回答で変わる箇所に ⏸ を付けている）
- 作業の流れ: `TODO.md`
- ステータス: **回答待ち（未 fix）**

各項目の「あなたの回答」欄に記号か自由記述を書いてください。

---

## Q1 — 本番ドメインの DNS をどこで持つか

- Workers に独自ドメイン（Custom Domain）を付けられるのは、ネームサーバーが Cloudflare にある zone だけ。Pages と違い、外部の DNS のままでは付けられない
- 今はドメインを Route 53 Domains で買い、DNS も Route 53 の hosted zone で持っている。`api.<domain>`（ALB / API Gateway への ALIAS）と ACM の検証レコードを、Terraform が `env/dev`・`env/prd`・`env/min` で作っている
- Cloudflare の DNS は無料。Route 53 の hosted zone は月 $0.50 とクエリ課金

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 登録は Route 53 Domains のまま、ネームサーバーだけ Cloudflare に向ける **（推奨）** | ドメインの請求・自動更新は AWS のまま / 手順書の「Route 53 Domains で買う」はそのまま使える / 変える設定は NS の 1 か所 | api と ACM のレコードを Cloudflare に移す（Q2）/ NS の反映を待つ間（48 時間以上）、Route 53 と Cloudflare の両方に同じレコードを保つ / DNS が AWS の外になる |
| b | ドメインの登録も Cloudflare Registrar に移す | 更新料が卸値（上乗せなし）になる / ドメインと DNS を 1 か所で管理できる | 移管の手続きに数日かかり、取得や移管から 60 日以内は移せない / 手順書の「Route 53 Domains で買う」を書き換える / 差は .com で年に数ドル / a の作業もすべて要る |
| c | DNS は Route 53 のまま、フロントは `*.workers.dev` の URL で公開する | DNS とインフラに触らない | 本番の URL が独自ドメインでなくなる / ホストが変わるので、ログイン中の全員がログアウトされ、Google の redirect URI と api の `FRONTEND_URL` も変わる / 独自ドメインに戻すには結局 a が要る |

> **推奨は a。** Workers に独自ドメインを付ける最小の変更で、ドメインの契約と手順書の購入手順を変えずに済む。b の差額は小さく、移管の待ち時間に見合わない。

**あなたの回答**:

---

## Q2 — Cloudflare に移す DNS レコードを何で管理するか

- 移すのは `api.<domain>`・`api.dev.<domain>`（ALB の DNS 名への CNAME）、min の `api.<domain>`（API Gateway への CNAME）、ACM の検証 CNAME
- 今は `modules/acm` が検証レコードを作って `aws_acm_certificate_validation` で検証の完了を待ち、`modules/route53`（min は `env/min` に直書き）が api のレコードを作っている
- フロントのホストのレコードは、どの案でも wrangler が deploy 時に作る（Terraform では持たない）
- Q1 で c を選んだ場合は不要

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | Terraform の cloudflare provider で `env/*` から作る **（推奨）** | 今と同じく apply だけで api と ACM のレコードがそろい、ACM の検証待ちも apply の中で終わる / レコードがコードに残る / 環境を作り直して ALB の DNS 名が変わっても apply で追従する | provider が 1 つ増える / Cloudflare の API token（その zone の DNS 編集だけ）を GitHub Environment の secret とローカルに置く / `modules/acm`・`modules/route53` と `env/dev`・`env/prd`・`env/min` を書き換える |
| b | Cloudflare の画面で手で作る（Terraform は値を output するだけ） | Terraform の変更は Route 53 のリソースを外すだけ / Cloudflare の token を CI に置かない | 新しい環境の apply が ACM の検証待ちで止まり、その間に手でレコードを入れる / 環境を作り直して ALB の DNS 名が変わるたびに手で直す / レコードがコードに残らず、手順書に書くことが増える |

> **推奨は a。** 今の「apply すれば api に HTTPS でつながる」を保てる。token の権限はその zone の DNS 編集だけに絞れる。

**あなたの回答**:

---

## Q3 — apps/admin も今回 Cloudflare に移すか

- `docs/onboarding/deploy-prd.md` には web を Vercel に出す手順しか無く、admin の置き場所は書かれていない
- admin は web と同じく `proxy.ts` で認証を見ている（OpenNext の対応が試験的なリスクは同じ）。加えて `next/image`（Cloudflare Images の binding が要る）、svgr の loader、大きい依存（apexcharts・fullcalendar・jvectormap）がある
- Workers Paid は Worker の数で料金が変わらないので、admin を足しても月 $5 のまま

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | web と一緒に移し、`admin.<domain>` / `admin.dev.<domain>` で公開する **（推奨）** | web と同じ手順・設定（`wrangler.jsonc`・ビルド・デプロイ）でそろう / admin の置き場所が決まる / 費用は増えない | admin の分の確認が増える（画像・svgr・Worker のサイズ）/ Google の OAuth クライアントに admin のホストの redirect URI を足す |
| b | 今回は web だけ移し、admin は別のタスクにする | 移行の範囲が小さく、`proxy.ts` のリスクを web だけで確かめられる | admin の置き場所が決まらないまま残る / 後で同じ作業（OpenNext・Workers・デプロイの設定）をもう一度行う |

> **推奨は a。** 追加の費用が無く、web で作る設定をほぼそのまま使える。admin 固有の確認（画像・サイズ）は step2 に分けるので、web の移行は待たない。

**あなたの回答**:

---

## Q4 — Workers への deploy を何で行うか

- 今の web は Vercel の Git 連携で、`main` への push で本番に出ている。api・worker・cron は GitHub Actions の workflow_dispatch（`Deploy to AWS dev` / `prd`）で出している
- Workers Builds（Cloudflare の Git 連携）は、本番のブランチへの push で deploy し、ほかのブランチでプレビューを作る。ビルド変数は Cloudflare の画面で設定する
- `NEXT_PUBLIC_APP_URL` はビルド時に埋め込むので、どの案でもビルドの側に環境ごとの値を置く

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | Workers Builds **（推奨）** | 今の Vercel と同じ動き（`main` への push で deploy、ブランチでプレビュー）/ CI の workflow を書かない / app ごとにビルドのきっかけになるパスを絞れる | ビルドのコマンドとビルド変数は Cloudflare の画面に置かれ、リポジトリに残らない（`wrangler.jsonc` の vars とホストは残る）/ deploy に承認ゲートが無い（今の Vercel と同じ） |
| b | GitHub Actions から wrangler で deploy する | 設定がすべてリポジトリに残る / 既存の `Deploy to AWS` と同じく workflow_dispatch と GitHub Environments で動かせ、承認ゲートも付けられる | web・admin × dev・prd の workflow を書く / Cloudflare の API token（Workers の deploy 権限）を GitHub に置く / プレビューを作るなら別の workflow が要る / `main` に入れても自動では出なくなり、今の運用から変わる |

> **推奨は a。** 移行の目的は費用で、deploy の運用は今の Vercel のまま変えないのが最小の変更になる。承認ゲートが要るなら、移行後に b へ切り替えられる（`wrangler.jsonc` はどちらでも同じ）。

**あなたの回答**:

---

## 回答があるまで私がやらないこと

- step2（admin を OpenNext でビルドする）の手順書を書く（Q3）
- step3（DNS のレコードを Cloudflare に作る）の手順書を書く（Q1・Q2）
- step4（NS を Cloudflare に切り替える）の手順書を書く（Q1）
- step5（Workers を作り、ドメインを付け替える）の手順書を書く（Q4）
- README の ⏸ の箇所を確定させる
