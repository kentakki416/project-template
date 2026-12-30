# API の一覧

## health

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| GET | `/api/health` | 不要 | プロセスが動いているかを返す（DB・Redis は見ない） |
| GET | `/api/health/ready` | 不要 | DB と Redis に繋がるかを返す。どちらかが落ちていれば 503 |

## auth

| メソッド | パス | 認証 | 何をするか |
| --- | --- | --- | --- |
| POST | `/api/auth/google` | 不要 | Google でログインする。初めてのアカウントならユーザーを作る。認可 code が期限切れ・使用済み・不正なときは 401 |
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
| POST | `/api/admin/auth/google` | 不要 | Google で admin としてログインする。認可 code が期限切れ・使用済み・不正なときは 401、email が Google で確認されていないか、`admins` テーブルに無いときは 403 |
| POST | `/api/admin/auth/dev-login` | 不要 | `@dev.local` の admin として Google を通さずにログインする。ローカルだけ |
| POST | `/api/admin/auth/refresh` | 不要 | admin の refresh token を新しい access token・refresh token に取り替える |
| POST | `/api/admin/auth/logout` | 不要 | admin の refresh token を失効させる |
| GET | `/api/admin/me` | admin | ログイン中の admin の情報を返す |
| GET | `/api/admin/users` | admin | ユーザーの一覧を、名前・email・ログイン方法・登録日で絞り、ページに区切って返す |
| GET | `/api/admin/users/:id` | admin | ユーザーの詳細（プロフィールと紐付いたログイン方法）を返す |
