# PR 7 — otel・deploy: `service.version`

## 何をするか

deploy の workflow がイメージのタグ（コミットの SHA の先頭 12 桁）を build arg で Dockerfile に渡し、api・worker・cron が `SERVICE_VERSION` として読んで `startTelemetry` に渡す。`@repo/otel` は値があるときだけ resource に `service.version` を付ける。PR 3 の `@repo/otel` が前提。

## 対象

- [2-design.md](../2-design.md) の「`service.version`」「設定（env）」（D11・D14）
- deploy の workflow: `deploy-aws-dev.yml`・`deploy-aws-prd.yml`・`deploy-aws-min.yml` の api・worker・cron のイメージのビルド

## 処理の流れ

1. `@repo/otel` の `StartTelemetryOptions` に `serviceVersion?: string` を足す。`createNodeSdk` は、値があるときだけ `service.version` を resource に足して `NodeSDK` に渡す
   1. `OTEL_RESOURCE_ATTRIBUTES` に `service.version` があれば、そちらが勝つこと（env の detector が最後にあるため）をテストで確かめる。勝たないなら、勝つように直す
2. api・worker・cron の `env.ts` に `SERVICE_VERSION`（任意）を足す。build arg を渡さない `docker build` では空文字の env になるので、空文字は無いものとして扱う
3. 各 app の `instrumentation.ts` で `serviceVersion: env.SERVICE_VERSION` を渡す
4. api・worker・cron の Dockerfile の runner の、`CMD` の直前に `ARG SERVICE_VERSION` と `ENV SERVICE_VERSION=${SERVICE_VERSION}` を置く。値がデプロイごとに変わるので、ほかの層のキャッシュを外さないよう最後に置く
5. 3 つの deploy の workflow の、api・worker・cron の `docker buildx build` に `--build-arg SERVICE_VERSION=${{ steps.meta.outputs.image_tag }}` を足す（min の api は Lambda で SDK を起動しないが、同じ Dockerfile なので渡しておく）
6. ドキュメントを直す
   1. `packages/otel/README.md` の使い方に `serviceVersion` を足す
   2. `apps/{api,worker,cron}/CLAUDE.md` の env の表に `SERVICE_VERSION` を足す（deploy がイメージに入れる。ローカルでは無い）
   3. `docs/tech-stack/opentelemetry.md` の resource の説明に `service.version` を足す

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `packages/otel/src/telemetry.ts` | 変更 | `serviceVersion` |
| `packages/otel/src/node-sdk.ts` | 変更 | 値があるときだけ resource に足す |
| `packages/otel/test/telemetry-started.test.ts` | 変更 | resource に付く・付かない、env が勝つ |
| `apps/{api,worker,cron}/src/env.ts` | 変更 | `SERVICE_VERSION` |
| `apps/{api,worker,cron}/src/instrumentation.ts` | 変更 | `serviceVersion` を渡す |
| `apps/{api,worker,cron}/Dockerfile` | 変更 | `ARG`・`ENV` |
| `.github/workflows/deploy-aws-{dev,prd,min}.yml` | 変更 | `--build-arg` |
| `packages/otel/README.md`・`apps/{api,worker,cron}/CLAUDE.md`・`docs/tech-stack/opentelemetry.md` | 変更 | `SERVICE_VERSION` と `service.version` |

<details><summary>コード例</summary>

```ts
SERVICE_VERSION: z.string().optional().transform((value) => value || undefined),
```

```dockerfile
ARG SERVICE_VERSION
ENV SERVICE_VERSION=${SERVICE_VERSION}
CMD ["node", "dist/index.js"]
```

</details>

## 動作確認

- `@repo/otel` のテスト
  - `serviceVersion` を渡すと、送った span の resource に `service.version` が付く
  - 渡さない・空文字のときは付かない
  - `OTEL_RESOURCE_ATTRIBUTES=service.version=x` があると、`x` が付く
- 各 app の env のテスト（あれば）で、`SERVICE_VERSION` が空文字のときに `undefined` になる
- ローカルで api のイメージを `--build-arg SERVICE_VERSION=abc123def456` でビルドし、`OTEL_EXPORTER_OTLP_ENDPOINT` をローカルの ClickStack に向けて起動し、リクエストのトレースの resource に `service.version=abc123def456` があることを UI で見る
- build arg を渡さずにビルドしたイメージが、env の検証で落ちずに起動し、`service.version` が付かない
- workflow の YAML を `actionlint`（無ければ目で）確かめ、3 つの workflow の api・worker・cron のビルドすべてに `--build-arg` が入っている（`grep -c` で数える）
