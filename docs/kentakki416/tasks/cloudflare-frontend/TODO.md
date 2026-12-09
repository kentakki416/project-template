# TODO — フロントエンドを Cloudflare Workers に移す

web と admin を Vercel から Cloudflare Workers に移し、DNS を Cloudflare に移して、Vercel を解約する。

- 対象: 設計書 `docs/kentakki416/tasks/cloudflare-frontend/` → 実装 PR（step ごと。base は main）
- 判断待ち: `judge-yourself.md` の Q1〜Q4（⏸ 印の項目）

## 1. 調査

- [x] Vercel と Cloudflare の料金を比べる
- [x] OpenNext の Next.js 16 対応と未対応の機能を確かめる
- [x] web・admin が使う Next.js の機能を洗い出す
- [x] DNS・ACM のレコードを作っている Terraform を洗い出す

## 2. 設計書

- [x] README（仕様 / 設計）を書く
- [x] docs/kentakki416/tasks/README.md に追記する
- [ ] step1: web を OpenNext でビルドする
- [ ] ⏸ Q3 step2: admin を OpenNext でビルドする
- [ ] ⏸ Q1 Q2 step3: DNS のレコードを Cloudflare に作る
- [ ] ⏸ Q1 step4: NS を Cloudflare に切り替える
- [ ] ⏸ Q4 step5: Workers を作り、ドメインを付け替える
- [ ] step6: 後片付けと手順書の書き換え

## 3. 実装（base は main）

- [ ] step1 の PR
- [ ] ⏸ Q3 step2 の PR
- [ ] ⏸ Q2 step3 の PR
- [ ] ⏸ Q1 NS を切り替える
- [ ] ⏸ Q4 dev の Worker で認証まで確かめる
- [ ] ⏸ Q4 prd のドメインを Workers に付け替える

## 4. 後片付け

- [ ] ⏸ Q1 Route 53 のレコードと hosted zone を消す
- [ ] step6 の PR（手順書の書き換え）
- [ ] Vercel のプロジェクトを消し、Pro を解約する
- [ ] TODO.md / judge-yourself.md を消す
