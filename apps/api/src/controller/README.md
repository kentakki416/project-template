# API の一覧

api が受け付ける API の一覧。パスと、何をする API かだけを書く。リクエストとレスポンスの形は `@repo/api-schema`、作業の決まりは [`apps/api/CLAUDE.md`](../../CLAUDE.md) にある。

API を足す・パスや認証や役割を変える・消すときは、同じ PR でこの表も直す。

認証の列の意味は次のとおり。

- **不要**：トークンが無くても呼べる。`/api/admin` の下でなければ、一般ユーザーのトークンが付いているときはログイン中のユーザーとして扱う
- **ユーザー**：一般ユーザーの access token（Bearer）が要る。無い・検証できなければ 401
- **admin**：admin の access token（Bearer）が要る。一般ユーザーのトークンでは呼べない

「ローカルだけ」は `NODE_ENV` が `production` でない環境だけで、dev・min・prd には無い（404）。

## 目次

- [health](#health)
- [auth](#auth)
- [user](#user)
- [events](#events)
- [memo](#memo)
- [admin](#admin)

## health

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| GET | `/api/health` | 不要 | プロセスが動いているかを返す（DB・Redis は見ない） |
| GET | `/api/health/ready` | 不要 | DB と Redis に繋がるかを返す。どちらかが落ちていれば 503 |

## auth

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| POST | `/api/auth/google` | 不要 | Google でログインする。初めてのアカウントならユーザーを作る |
| POST | `/api/auth/dev-login` | 不要 | email で選んだユーザーとして OAuth を通さずにログインする。ローカルだけ |
| POST | `/api/auth/refresh` | 不要 | refresh token を新しい access token・refresh token に取り替える |
| POST | `/api/auth/logout` | 不要 | refresh token を失効させる |

## user

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| GET | `/api/user` | ユーザー | ログイン中のユーザーのプロフィールを返す |

## events

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| POST | `/api/events` | ユーザー | web の行動イベントをまとめて受け取り、分析用に送出する。受け付けた件数を返す |

## memo

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| GET | `/api/memo` | 不要 | メモの一覧を新しい順に返す |
| GET | `/api/memo/:id` | 不要 | メモを 1 件返す |
| POST | `/api/memo` | 不要 | メモを作る |
| PUT | `/api/memo/:id` | 不要 | メモのタイトルと本文を書き換える |
| DELETE | `/api/memo/:id` | 不要 | メモを消す |

## admin

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| POST | `/api/admin/auth/google` | 不要 | Google で admin としてログインする。`admins` テーブルに無い email は 403 |
| POST | `/api/admin/auth/dev-login` | 不要 | `@dev.local` の admin として Google を通さずにログインする。ローカルだけ |
| POST | `/api/admin/auth/refresh` | 不要 | admin の refresh token を新しい access token・refresh token に取り替える |
| POST | `/api/admin/auth/logout` | 不要 | admin の refresh token を失効させる |
| GET | `/api/admin/me` | admin | ログイン中の admin の情報を返す |
| GET | `/api/admin/users` | admin | ユーザーの一覧を、名前・email・ログイン方法・登録日で絞り、ページに区切って返す |
| GET | `/api/admin/users/:id` | admin | ユーザーの詳細（プロフィールと紐付いたログイン方法）を返す |
