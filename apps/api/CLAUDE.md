# apps/api

Express.js API サーバー（port 8080）。

## Commands

```bash
pnpm dev           # ホットリロード起動
pnpm test          # ローカル用（dotenvx で .env.local を復号して vitest run）
pnpm test:ci       # CI 用（env は外部から渡す前提。migrate + vitest run）
pnpm test:watch    # 変更ファイルだけ再実行
pnpm test:coverage # カバレッジ計測（coverage/ に出力）
```

テストランナーは Vitest。`describe` / `it` / `expect` / `vi` は `globals: true` で展開済みなので import 不要。

## レイヤード構成

`Router → Controller → Service → Repository → (Drizzle / Redis)`

| レイヤー | 場所 | 守ること |
| --- | --- | --- |
| Router | `src/routes/` | controllers は optional なオブジェクトで受け、存在する場合のみルート登録 |
| Controller | `src/controller/{feature}/` | API と 1 対 1。**try-catch を書かない**。`Result` は必ず `sendError` 経由で返す |
| Service | `src/service/` | `export const` のアロー関数。**戻り値は必ず `Promise<Result<T>>`** |
| Repository | interface は `src/repository/`、実装は `src/repository/drizzle/` `src/repository/redis/` | **service / controller は `src/repository` バレルから interface だけ import する**（実装ディレクトリから import しない）。**DB の repository を足すときは `test/repository/` に実 DB で検証するテストを加える** |
| Domain 型 | `@repo/domain` | 業務が決める形の型と、業務の判定・計算。`@repo/api-schema` にも Drizzle にも依存しない |

- **Service の Repository 引数は単一でも `repo: { xxxRepository }` のオブジェクトにまとめる**。将来 Repository が増えてもシグネチャを変えずに済むため
- **DI は `src/index.ts`** で Repository → Controller → Router の順に組み立てる。実装クラスを import してよいのはここと Controller インテグレーションテストだけ
- **トランザクション**: 抽象は `src/repository/transaction.ts`、実装は `src/repository/drizzle/transaction-runner.ts`。`TransactionContext` は不透明トークンなので、service から `tx` で直接クエリを書くことはできない（型エラーになる）

## 行動イベントの送出

`@repo/events` の `EventTracker` を service の第 3 引数（`deps`）で受け取り、**操作が成功したときだけ**記録する。失敗を記録したい場合は別イベントにする（成功イベントに成否フラグを混ぜると集計時に事故る）。

- **送出は `await` しない。** `EventTracker.track()` の戻り値は `void` で、失敗は実装側が catch する
- **`userId` は、controller の `execute` で `req` を `AuthRequest`（`src/middleware/auth.ts`）として受け取り、`req.userId` を読む。** `/api/memo` のように `PUBLIC_PATHS` に含まれるパスは未ログインでも呼べるため `undefined` になりうる。**匿名ユーザーは追跡しない方針**なので、その場合は送出をスキップする
- **auth middleware は公開パスでも optional 認証を行う。** トークンがあれば `req.userId` を埋め、無くても 401 にしない。早期 return すると公開パスで有効なトークンを渡しても userId が入らず、イベントが永久に記録されない
- `POST /api/events` は `PUBLIC_PATHS` に含めない（認証必須）。`userId` はボディから受け取らず server 側で解決する

## エラーハンドリング（Result 型）

`@repo/errors` の `Result<T>` を使う。**業務エラー（4xx）は値で返し、想定外エラー（DB 障害等）は throw する**、が原則。

- **Service**: 業務エラーは `return err(conflictError(...))`。想定外エラーは **catch せずそのまま伝播させる**
- **Controller**: **try-catch を書かない**。`if (!result.ok)` は必ず `sendError`（`src/lib/send-error.ts`）経由で返す。`res.status().json()` を直接書くとログを書き忘れるため
- Service から別 Service を呼ぶときも `ok` 判定し、そのまま re-return するか再解釈する（例: pre-condition の 404 を 400 に変換）
- 想定外の throw / スキーマ違反は `src/middleware/unhandled-exception-handler.ts` が処理する（リクエストスキーマ違反 → 400 + `warn`、レスポンススキーマ違反とその他 → 500 + `error`）

try/catch を許容するのは次の 2 つだけ。

- **副次処理の意図的な握りつぶし**: 通知送信の失敗などメイン処理を成功扱いにしたい場合。`logger.warn` してから続行する
- **エラーを値に変換する必要がある場合**: `health-service` が個別のサービスチェック失敗を `status: "error"` に集約して必ず両方の status を返す、など

## テスト戦略

参考にする実装: `test/service/memo-service/`（ユニット）/ `test/controller/memo/`（インテグレーション）。

- **Service はユニットテスト**（`vi.fn()` で Repository をモック、DB 不要）、**Controller はインテグレーションテスト**（`supertest` で HTTP レイヤーから検証）
- **`describe` を「正常系」「異常系」で必ず分類する**。トップレベルはテスト対象（関数名 / エンドポイント）にし、その直下に分類の `describe` を置く。異常系の抜け漏れに気付きやすくするため
- **テストは接続先の DB と Redis を空にする**（`test/controller/setup.ts` の `cleanupTestData` が `public` スキーマの全テーブルを TRUNCATE し、`cleanupTestRedis` が FLUSHDB する）。開発用のデータを消さないよう、`test/vitest.setup.ts` は `DB_NAME` を `project-template_test` に、`REDIS_URL` を DB 1 に、設定されていても置き換え、`cleanupTestData` は接続先の DB 名が `_test` で終わらなければ止まる。この置き換えと確認を外さない
- **自前インフラ（Postgres / Redis）はモックしない**。キー名・TTL・型変換・SQL の誤りは mock では検出できない。**実 Redis を `vi.fn()` で差し替えるのは禁止**。モックしてよいのは外部 SaaS（Google OAuth / S3 / 課金 API）だけ
- **エラーメッセージ等の文字列は assertion しない**。文言変更・i18n・ログ改善のたびに無関係なテストが落ちるため。Service は `Result` の構造（`ok` / `statusCode` / `type`）、Controller は HTTP ステータスとボディの存在のみ検証する
- **アサーションは最終状態まで含める**。呼び出し回数だけでなく DB / Redis の結果まで確認する
- **オブジェクトは一括 assertion にする**。API レスポンス（外部契約）は `toEqual` + `expect.any(...)`（フィールド増減で落ちる方が望ましい）、DB 行（内部状態）は `toMatchObject`
- **境界値テストは必須**（日付フィルタの境界、条件分岐の境界）
- **Service のテストで自作の Fake（`InMemoryXxxRepository` など）を使うのは、1 つのテストの中で状態の読み書きが何度も絡むときだけ**。`vi.mock()` はテストをモジュールのパスに結びつけるので使わない
- **Service のテストは、正常系・業務エラー（`Result` の err）・想定外の throw がそのまま伝わること（`rejects.toThrow`）・依存を正しい引数で呼んだことを確かめる**
- **Controller のテストは、ルートを登録した後に `attachUnhandledExceptionHandler(app)` を呼ぶ**。本番と同じく、リクエストのスキーマ違反を 400、レスポンスのスキーマ違反と想定外の throw を 500 に変えた状態で確かめるため

## Admin API

管理画面（`apps/admin`）用の API。一般ユーザーの API と認証を完全に分ける。

- すべて `/api/admin/` 配下に置き、`src/routes/admin-router.ts` にまとめる。Controller は `src/controller/admin/`。Service / Repository は共通のものを使い、admin 専用のものだけを足す
- スキーマは `@repo/api-schema` の `admin/` に置く。一般ユーザーの API と同じ形なら re-export する
- **認証**: admin は `admins` テーブル（`users` とは別）。トークンは admin 専用の鍵（`JWT_ADMIN_ACCESS_SECRET` / `JWT_ADMIN_REFRESH_SECRET`）で署名し、payload は `{ adminId }`。refresh の jti は Redis の `admin_refresh_token:{jti}`。JWT の鍵 4 つが 1 つでも同じ値なら `src/env.ts` が起動を止める
- **`adminAuthMiddleware` は全体ではなく `/api/admin` の mount の中に置く**（`mountAdminApi`（`src/routes/admin-router.ts`）で mount する。テストの `createAdminTestApp` も同じ関数を使う）。Express 5 の mount は大文字小文字を区別しないので、全体に適用して文字列で比べると `/API/Admin/...` が判定をすり抜ける。一般ユーザーの `authMiddleware` は `/api/admin` を見ない
- admin の認証をしないパスは `ADMIN_PUBLIC_PATHS`（mount からの相対で、完全一致で比べる。google / refresh / logout と、production 以外の dev-login）
- **admin の登録**: `pnpm --filter @repo/db admin:create --email <email>`。dev / min / prd は GitHub Actions の「Admin Create」（`docs/deploy/prd.md`）。ローカルは seed で `admin@dev.local` が入り、`POST /api/admin/auth/dev-login` でログインできる（dev-login は `@dev.local` の admin しか受け付けない）

## 環境変数

`src/env.ts` に Zod スキーマをインラインで定義し、import 時に `safeParse` → 失敗なら `process.exit(1)`。値は `.env.local` に置き dotenvx で暗号化して git にコミットする（復号鍵は root の `.env.keys`）。

```bash
# 値の追加・変更は手書きせず dotenvx を使う。プロジェクトルートで実行する（理由はルートの README.md の「env は dotenvx で管理する」）
npx dotenvx set KEY "value" -f apps/api/.env.local
```

## 新エンドポイント追加の手順

1. `@repo/api-schema` にスキーマを定義（命名規則は `domain/api-schema/CLAUDE.md`）
2. Domain 型 → Repository → Service → Controller → Router の順に実装
3. `src/index.ts` の DI 組み立てに追加
4. Service のユニットテストと Controller のインテグレーションテストを書く
5. `src/controller/README.md` の一覧に足す（パス・認証・役割を変える・消すときも、同じ PR で直す）
