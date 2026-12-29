# @repo/logger

server-side app 共通のロガー。**ILogger インターフェース + 複数実装 (pino / winston / console / silent) + AsyncLocalStorage によるリクエストコンテキスト** を提供する。

## 目次

- [設計の意図](#設計の意図)
- [役割](#役割)
- [使い方](#使い方)
  - [通常のログ出力](#通常のログ出力)
- [実装の選び方](#実装の選び方)

## 設計の意図

**singleton（`LoggerFactory`）+ デフォルト `logger` を `Proxy` で遅延生成。** logger は middleware / test / 各層で使い回すので毎回 new したくない → singleton で 1 つに固定する。

> 💡 **なぜ `new Proxy` で遅延インスタンス化しているか**
> `import { logger }` した瞬間に実体（pino）を生成すると、dev では pino-pretty の **worker thread が自動起動**するなど eager な副作用が出る。logger を使わない app（queue の producer 等）まで無駄なオープンハンドルや初期化コストを負ってしまう。
> そこで `logger` を `Proxy` で包み、**実際にメソッド（`logger.info` 等）が呼ばれた時点**まで `LoggerFactory.getLogger()` を遅延させている。「import = 即インスタンス化」を避けつつ、利用側は普通に `logger.info(...)` と書ける。
> test では `LoggerFactory.reset()` でリセット、`LOGGER_TYPE=silent` で抑制する。

```ts
/** import しただけでは実体（pino / worker thread）を生成しない */
export const logger: ILogger = new Proxy({} as ILogger, {
  get(_target, property, receiver) {
    const instance = LoggerFactory.getLogger()   // ← 初回メソッド呼び出し時に生成
    const value = Reflect.get(instance as object, property, receiver)
    return typeof value === "function" ? value.bind(instance) : value
  },
})
```

## 役割

- 全 server-side app (api / cron / worker) で **同じ構造化ログ** を出力
- 環境変数 `LOGGER_TYPE` で実装を切り替え可能（コードは無変更）
- リクエスト / ジョブごとの `requestId` / `userId` を `AsyncLocalStorage` で全ログに自動付与
- 機密キー（`password`・`token`・`authorization` など）の値と、文字列の中の email・JWT・Bearer トークン（`Bearer` の後の部分）・カード番号を **自動で `[REDACTED]` にする**。message・metadata（キーと値。入れ子・配列の中も）・error の message と stack に効き、stdout にも OTLP にも元の値は出ない
  - カード番号は、13〜19 桁の数字（間のスペース・ハイフンを許す）のうち、主なブランドの先頭の数字で始まり、Luhn の検査に通るものだけを伏せる。英字に接した数字（UUID などの ID の一部）は伏せない。ID や時刻（ミリ秒の epoch は 13 桁）を伏せないため
  - 氏名・住所・電話番号・ユーザーが入力した文章は、形で見分けられないので伏せない
- Express / Next.js に依存しないため cron / worker からも使える

## 使い方

### 通常のログ出力

```ts
import { logger } from "@repo/logger"

logger.info("user created", { userId: 42 })
logger.warn("rate limit close", { remaining: 5 })
logger.error("payment failed", e, { orderId: 100 })
```

## 実装の選び方

| 実装 | 用途 |
| --- | --- |
| `pino`（デフォルト・推奨） | 本番。最高速 + 構造化 JSON |
| `winston` | 既存資産との互換が必要な場合 |
| `console` | ローカル開発で人が読む |
| `silent` | テスト時（ログを抑制） |