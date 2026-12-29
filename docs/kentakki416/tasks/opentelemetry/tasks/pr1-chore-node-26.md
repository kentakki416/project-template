# PR 1 — chore: Node を 26 に上げる

## 何をするか

Docker のイメージと CI の Node を 20 から 26 に上げ、ルートの `engines.node` を `>=22.15.0` にする。PR 3 で入れる OTel の package が `node >=22.15.0` を求めるための前提。

## 対象

- [2-design.md の「依存を上げる」](../2-design.md#依存を上げる)（D1 の回答 a）

## 処理の流れ

1. 4 つの Dockerfile の `FROM node:20-slim` を `node:26-slim` に替える（`base` と `runner` の両方）
2. CI の `actions/setup-node` の `node-version` を `'26'` に替える
3. ルートの `package.json` の `engines.node` を `>=22.15.0` にする。ルートの CLAUDE.md の「前提は Node.js >=18」と、README の環境構築の前提の版も同じ値に直す
4. ローカルの Node を 26 にして、`pnpm install`・`pnpm build`・`pnpm lint`・`pnpm test` を通す。落ちたら直す。依存の版を上げないと直らないものは、この PR で上げる
5. 4 つのイメージをビルドし、起動を確かめる

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `apps/api/Dockerfile` | 変更 | `node:26-slim`（2 か所） |
| `apps/worker/Dockerfile` | 変更 | 同上 |
| `apps/cron/Dockerfile` | 変更 | 同上 |
| `packages/db/Dockerfile.migration` | 変更 | `node:26-slim` |
| `.github/workflows/lint.yml`・`.github/workflows/test.yml` | 変更 | `node-version: '26'` |
| `package.json` | 変更 | `engines.node` を `>=22.15.0` |
| `CLAUDE.md`・`README.md`（ルート） | 変更 | 前提の Node の版 |

## 動作確認

- CI の lint・test が通る
- `docker buildx build -f <Dockerfile> .` で 4 つのイメージがビルドできる
- api のイメージを、ローカルの docker compose の Postgres・Redis につないで起動し、liveness の API が 200 を返す
- worker のイメージを起動し、ローカルの api でメモを作ると、ClickHouse の `events` テーブルに `memo_created` の行が入る
- cron のイメージで `cleanup-old-memos` を実行し、exit 0 で終わる
- migration のイメージで、ローカルの DB に migration が流れる（すでに当たっていれば何もせずに終わる）
