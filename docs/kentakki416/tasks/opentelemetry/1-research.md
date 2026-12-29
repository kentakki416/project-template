# 調査 — OpenTelemetry による計装

- 確かめたリビジョン: project-template `origin/main`（`598035d9`、2026-12-29）

## 要件

1. api・worker・cron が、OpenTelemetry（OTLP）でトレース・メトリクス・ログを送れる
2. 送り先（ClickStack・Datadog・New Relic など）を替えるとき、アプリのコードを変えずに済む
3. 送り先を設定しない限り、何も送らない（テンプレートの既定は送らない）
4. api のリクエストから、そのリクエストが積んだ worker のジョブまでを、1 本のトレースでたどれる
5. アプリのログに `trace_id`・`span_id` が付き、ログからトレースへたどれる
6. ローカルで、トレース・メトリクス・ログを画面で見られる
7. OTel の送出に失敗しても、リクエスト・ジョブ・タスクは失敗しない
8. 行動イベント（`@repo/events`）は OTel に載せず、今の経路（BullMQ → worker → ClickHouse）のままにする
9. ~~web・admin（Next.js のサーバー側）がトレースを OTLP で送り、api へのリクエストを同じトレースにつなぐ（R4 の回答）~~ 取り下げ。web・admin のデプロイ先が Vercel でなくなる可能性があるため、スコープから外す（2026-12-29 の回答）
10. min（Lambda）の api では OTel を動かさない。Cloudflare に移すかが決まってから考える（R3 の回答）
11. メトリクスとして、HTTP・DB・Redis の数と所要時間、Node のランタイム、ジョブの処理数・失敗数・キューの滞留を取れる（R5 の回答）。業務の数（ログイン数・メモの作成数など）はメトリクスにせず、ClickHouse の行動イベントを集計して見る（2026-12-29 の回答）
12. dev・prd の ECS では、アプリの横に置いた Collector を通して送り、送り先を Collector の設定だけで替えられる（R2 の回答）
13. 送り先が決まるまで、AWS の環境から外部へは送らない（R1 の回答）
14. OTLP で送るログは warn と error だけにする。stdout には、今のロガーが出すレベルのログを全部、今のまま出す（production は info 以上、それ以外は debug 以上）（2026-12-29 の回答）

<details><summary>元の文</summary>

> 質問ですが、今の私のテンプレートにはevent-trackerはありますが、otelのログとメトリクスの軽装処理はないですよね？将来はclickstackやdatadogやnew relicなど様々なツールに対応できるようにotelで計装した方が良いかなと思っているのですが、どうでしょうか？確認してください

> おっけい、それで設計して

> lambdaはワンチャンcloudflareに移動する可能性がありますよ

> R1はa / R2はa / R3はa / R4はb / R4は一旦、a,b,c全て
> また、バージョンは全てあげて問題ないです。コンテナの並び順も推奨でOK
> ローカルのclickstackが被るならapiを8000とかにしても良いです。

（2 つ目の「R4」は R5 への回答と読んだ）

> webとadminはvercelではない可能性もあります一旦、webとadminはスコープから外そうか

> D2はイメージがついていないので一旦推奨案でOKだけど、clickstackにはログはエラーログとwarnログだけ送ろうと思っている
> ログはwarnとerrorだけをotelに送信するけど、通常のログには全部出すよ

> あとはサイドカーへの送信と、サイドカーからアプリケーションへの送信の設計

> aでOK
>
> つまり、アプリからサイドカーは、api送信とかではなく、自動でサイドカーが収集するイメージ？
> ②は圧縮して、メモリに保存して、まとめて送るイメージ？

> また、サイドカーにすることで切り替えを簡単にできるのはわかったけど、アプリにメトリクスを送る際に、一件ずつメトリクスを送るのか、それともある程度まとめて送るのかは誰が調整するの、アプリからサイドカー、サイドカーからclickstackと２つで考える必要があるよね？

「それで」は、直前の回答で示した次の方針を指す（回答の要約）。

- event-tracker とは分け、運用の観測用として足す
- `http`・`express`・`pg`・`ioredis` は自動計装、BullMQ は `bullmq-otel` で api → worker をつなぐ、pino のログに `trace_id` を足す
- アプリと送り先の間に Collector を挟む（ECS はサイドカー、Lambda は extension）
- 既定は無効にし、サンプリングを最初から入れる
- SDK の起動を `packages/otel` に置き、api・worker・cron の入口で 1 回呼ぶ
- 順番: ① api・worker・cron のトレースとログの `trace_id` ② Collector とローカルで見る場所 ③ メトリクス ④ web・admin（Next.js）。mobile はその後

</details>

## 今の実装

### 範囲

- アプリ: api（Express。同じイメージを ECS と Lambda〈min〉で動かす）、worker（BullMQ の常駐）、cron（ECS RunTask で 1 回実行して exit）
- package: `@repo/logger`・`@repo/queue`・`@repo/events`
- インフラ: `infra/terraform` の ECS（`ecs-workload`・`ecs-cluster`）と Lambda（`lambda-function`）、deploy の workflow（dev・prd・min）
- ローカル: ルートの `docker-compose.yaml`（Postgres・Redis・ClickHouse）
- web・admin・mobile は OTel に関わるコードを持たない（範囲に入れるかは R4）

### 挙動

**ログ**

| 条件 | 起きること | 出典 |
|---|---|---|
| どの app でもログを出す | `LOGGER_TYPE`（既定 `pino`）の実装が、1 件を 1 行の JSON にして stdout に出す。`NODE_ENV=development` のときだけ pino-pretty で整形する | C1, C2 |
| ログのレベル | `NODE_ENV=production` なら info 以上、それ以外は debug 以上。各 app の `env.ts` は `LOG_LEVEL` を検証するが、ロガーはこの値を読まない | C2, C3 |
| metadata に `password`・`token` などのキーがある | 値を `[REDACTED]` にして出す | C4 |
| api がリクエストを受ける（`/api/health`・`/api/health/ready` 以外） | `requestId`（UUID）を振り、`AsyncLocalStorage`（`logContext`）で、以降のそのリクエストのログに `requestId`・`userId` を付ける。受けたときと送り終えたときにアクセスログを出す | C5 |
| worker がジョブを処理する | ログのコンテキストは無い。`jobId` は一部のログ（失敗・完了・track-event の書き込み）の metadata に個別に入る | C6, C7 |
| cron がタスクを実行する | ログのコンテキストは無い | C8 |
| ECS で動く | stdout が awslogs で CloudWatch Logs の `/ecs/{name}` に入る | C9 |
| Lambda（min）で動く | stdout が CloudWatch Logs の `/aws/lambda/{name}` に入る（log format は Text） | C10 |

**トレース・メトリクス**

| 条件 | 起きること | 出典 |
|---|---|---|
| api が行動イベントを送出する | `track-event` のジョブのデータは `events` だけで、`requestId` も trace の情報も入らない。worker のログを、元の api のリクエストと結び付ける手段が無い | C11, C12 |
| api が積むジョブ | api が作る Queue は `track-event` だけ。`process-memo` の Queue を積むコードは api に無い（worker は consume する） | C25 |
| アプリのメトリクス・トレース | 出していない。`@opentelemetry/*`・`dd-trace`・`newrelic`・`prom-client` はどの `package.json` にも無い | C13 |
| インフラのメトリクス | ECS の Container Insights は dev・prd で有効（module の既定）、min で無効。Lambda・API Gateway は AWS の標準のメトリクスだけ。CloudWatch のアラームは Terraform に無い | C14 |

**プロセスの起動と終わり方**

| 条件 | 起きること | 出典 |
|---|---|---|
| コンテナを起動する | `tini -- node dist/index.js`（cron は `dist/task/cleanup-old-memos.js`）。ベースのイメージは `node:20-slim` | C18 |
| ローカルで起動する | `dotenvx run -f .env.local -- tsx watch src/index.ts` | C19 |
| モジュールの形式 | CommonJS（tsconfig の `module` は `node16`、`package.json` に `"type": "module"` が無い） | C20 |
| api が SIGTERM・SIGINT を受ける | 新しい接続を止め、処理中のリクエストが終わってから DB・Redis を閉じて exit 0 | C15 |
| worker が SIGTERM・SIGINT を受ける | consumer を閉じ（処理中のジョブを待つ）、データウェアハウス・DB・Redis を閉じて exit 0。失敗したら exit 1 | C16 |
| cron のタスクが終わる・シグナルを受ける | DB を閉じる。成功ならそのまま終わり、失敗は exit 1、シグナルは 130（SIGINT）・143（SIGTERM） | C8 |
| Lambda がレスポンスを返す | 実行環境が凍結される。そのため `FLUSH_EVENTS_BEFORE_RESPONSE=true`（min だけ）のとき、`res.end` の前に EventTracker の送出を最大 3 秒待つ | C17 |

**デプロイと設定**

| 条件 | 起きること | 出典 |
|---|---|---|
| ECS の task definition | コンテナは 1 つだけ。cron の deploy（dev・prd・min）は `containerDefinitions[0]` の image を書き換える。api・worker の deploy は、コンテナ名を指定して image を書き換える | C21, C22 |
| Lambda の env | deploy workflow が正本で、Secrets Manager の値に固定の値（`EVENT_TRACKER_TYPE`・`FLUSH_EVENTS_BEFORE_RESPONSE`）を足して設定する。Terraform は `environment` の変更を無視する | C10, C23 |
| ECS の secret | `secret_keys` に列挙した Secrets Manager のキーを渡す。キーを足すときは、先に Secrets Manager に値が要る（無いとタスクが起動しない） | C24 |
| ECS のタスクから外への通信（dev・prd） | タスクは private subnet にあり、NAT Gateway を通って外に出る。`ecs` の security group は、外向きの通信をすべて許している | C57 |
| ECS のタスクから外への通信（min） | NAT Gateway は無い。タスクに public IP を付けて、直接外に出る。外向きの通信をすべて許している | C58 |
| ECS の task definition の `network_mode` | `awsvpc`。同じタスクのコンテナは同じネットワークを使うので、`localhost` で互いに届く | C59 |
| deploy で古いタスクが止まるとき | 新しいタスクを先に起動し（dev は rolling で最大 200%、prd の api は Blue/Green）、古いタスクは ALB の target から外す。ALB は新しいリクエストを送らなくなり、送り済みのリクエストは draining の時間（既定 300 秒。設定していない）まで待つ。draining が終わってから、ECS がコンテナに SIGTERM を送り、`stopTimeout`（既定 30 秒）を過ぎると SIGKILL を送る | C61 |
| Terraform が task definition を変えたとき | Terraform の task definition のイメージは `:latest` だが、deploy はコミットの SHA のタグだけを push し、`:latest` を push しない。api・worker のサービスは task definition の変更を無視し、次の deploy が family の最新の revision（Terraform が作ったもの）を読んでイメージだけを差し替える。cron の Scheduler は family の名前で起動するので、Terraform が作った revision（`:latest`）を次の実行からそのまま使う。コードから読んだことで、動かして確かめてはいない | C60 |

<details><summary>コード（30 件）</summary>

| # | 場所 | 何をしているか |
|---|---|---|
| C1 | `packages/logger/src/logger-factory.ts:14` | `LOGGER_TYPE`（既定 pino）でロガーを作る |
| C2 | `packages/logger/src/pino-logger.ts:19`, `:36`, `:46` | レベルを `NODE_ENV` で決め、`mixin` で `logContext` を足し、development だけ pino-pretty、それ以外は stdout |
| C3 | `apps/api/src/env.ts:45`, `apps/worker/src/env.ts:17`, `apps/cron/src/env.ts:12` | `LOG_LEVEL` の検証（読む側が無い） |
| C4 | `packages/logger/src/redact.ts:8` | マスクするキーの一覧 |
| C5 | `apps/api/src/middleware/request-logger.ts:17` | `requestId` を振り、`logContext.run` で以降のログに付ける |
| C6 | `packages/queue/src/bullmq-queue.ts:143` | ジョブの失敗・完了のログに `jobId` を入れる |
| C7 | `apps/worker/src/jobs/track-event.ts:26` | 書き込んだ件数と `jobId` の debug ログ |
| C8 | `apps/cron/src/run-task.ts:24` | タスクを 1 回実行し、DB を閉じて終了コードを決める |
| C9 | `infra/terraform/aws/modules/ecs-workload/main.tf:7`, `:52` | log group と awslogs の設定 |
| C10 | `infra/terraform/aws/modules/lambda-function/main.tf:48`, `:56` | Lambda の log group、`environment`・`image_uri` の `ignore_changes` |
| C11 | `packages/events/src/queue-tracker.ts:41` | イベントに `eventId`・`occurredAt` を付けて 1 ジョブにまとめて積む |
| C12 | `packages/queue/src/bullmq-queue.ts:47` | `Queue.add` に渡すのは data と `delay`・`jobId` だけ |
| C13 | `apps/api/package.json`, `apps/worker/package.json`, `packages/*/package.json` | 依存の一覧 |
| C14 | `infra/terraform/aws/modules/ecs-cluster/variables.tf:6`, `infra/terraform/aws/env/min/main.tf:271` | Container Insights の既定（true）と min の無効化 |
| C15 | `apps/api/src/index.ts:235` | api の shutdown |
| C16 | `apps/worker/src/runtime/graceful-shutdown.ts:18` | worker の shutdown |
| C17 | `apps/api/src/middleware/flush-events.ts:33`, `apps/api/src/index.ts:154` | レスポンスの前に EventTracker の flush を待つ middleware |
| C18 | `apps/api/Dockerfile:54`, `:76`, `:81`, `apps/worker/Dockerfile:44`, `:60`, `apps/cron/Dockerfile:62` | ベースのイメージと起動のコマンド |
| C19 | `apps/api/package.json:12` | ローカルの起動 |
| C20 | `packages/typescript-config/base.json`, `apps/api/tsconfig.json` | `module: node16`（CommonJS） |
| C21 | `.github/workflows/deploy-aws-dev.yml:401`, `deploy-aws-prd.yml:457`, `deploy-aws-min.yml:546` | cron の task definition の `containerDefinitions[0].image` を書き換える |
| C22 | `.github/workflows/deploy-aws-dev.yml:313` | api の task definition をコンテナ名を指定して書き換える |
| C23 | `.github/workflows/deploy-aws-min.yml:402`, `:429` | Lambda の env を組み立てて `update-function-configuration` する |
| C24 | `infra/terraform/aws/env/dev/main.tf:586` | ECS に渡す secret のキーの一覧 |
| C25 | `apps/api/src/index.ts:116` | api は `track-event` の Queue だけを作る |
| C57 | `infra/terraform/aws/env/dev/main.tf:57`, `:153`、`infra/terraform/aws/env/prd/main.tf:60`, `:166` | NAT Gateway を作り、`ecs` の security group の外向きをすべて許す |
| C58 | `infra/terraform/aws/env/min/main.tf:45`, `:64`, `:316` | NAT Gateway を作らず、`ecs` の外向きを許し、タスクに public IP を付ける |
| C59 | `infra/terraform/aws/modules/ecs-workload/main.tf:24` | task definition の `network_mode = "awsvpc"` |
| C61 | `infra/terraform/aws/modules/alb/main.tf:23`, `:45`、`infra/terraform/aws/modules/ecs-workload/main.tf:164`、https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-connection-draining.html | target group に `deregistration_delay` を設定していない（既定 300 秒）。rolling の最小 50%・最大 200%。ECS は target の draining が終わってから SIGTERM を送る |
| C60 | `infra/terraform/aws/env/dev/main.tf:610`, `:738`、`.github/workflows/deploy-aws-dev.yml:124`, `:308`, `:397`、`infra/terraform/aws/modules/ecs-schedule-task/main.tf:80`, `:101`、`infra/terraform/aws/modules/ecs-workload/main.tf:185` | Terraform のイメージの `:latest`、deploy の SHA のタグと family からの読み込み、Scheduler の family の指定、サービスの `ignore_changes` |

</details>

### 処理の流れ（今）

```mermaid
flowchart LR
    api["api"] -- "stdout（JSON）" --> cwl[("CloudWatch Logs")]
    api -- "track-event のジョブ<br/>（events だけ）" --> redis[["Redis（BullMQ）"]]
    redis --> worker["worker"]
    worker -- "INSERT" --> ch[("ClickHouse")]
    worker -- "stdout（JSON）" --> cwl
    cron["cron"] -- "stdout（JSON）" --> cwl
```

1. api はリクエストごとに `requestId` を振り、そのリクエストのログに付けて stdout に出す
2. api の service が行動イベントを送出すると、`track-event` のジョブが Redis に積まれる。ジョブには `requestId` も trace の情報も入らない
3. worker がジョブを取り出して ClickHouse に書く。worker のログには `requestId` が無く、`jobId` だけが一部のログに入る
4. cron はタスクの開始と終了のログを stdout に出す
5. ECS・Lambda の stdout は CloudWatch Logs に入る。トレースとアプリのメトリクスはどこにも出ない

### ライブラリと外部サービス

| ライブラリ・サービス | 使っている版 | わかったこと | 出典 |
|---|---|---|---|
| express | 5.1.0 | `@opentelemetry/instrumentation-express` の対象は `>=4 <6` | C26 |
| pg | 8.23.1 | `@opentelemetry/instrumentation-pg` の対象は `>=8.0.3 <9` | C27 |
| ioredis | 5.10.1 | `@opentelemetry/instrumentation-ioredis` の対象は `>=2 <7` | C28 |
| pino | 10.1.0 | `@opentelemetry/instrumentation-pino` の対象は `>=5.14 <11`。span の中で出したログに `trace_id`・`span_id`・`trace_flags` を足し（log correlation）、OTel の Logs SDK にも送る（log sending、pino 7 以上）。Logs SDK が無ければ送る方は何もしない | C29 |
| bullmq | 5.78.0 | `Queue`・`Worker` の options に `telemetry` がある（インストール済みの型で確認）。`bullmq-otel` を渡すと、`add` したときの trace の情報をジョブに入れ、Worker がそれを親にして span を作る。ジョブごとに `omitContext` で切れる | C30 |
| bullmq-otel | 未導入 | 最新の 2.x（2.0.2）は `bullmq >=6`（peerDependencies）が前提。1.x の最後の 1.3.1 は `bullmq ^5.76.2` に依存（dependencies） | C31 |
| OpenTelemetry JS | 未導入 | traces・metrics・logs の 3 つとも API・SDK が stable。ただし `@opentelemetry/sdk-node` は experimental のパッケージ。保守するのは Node の Active・Maintenance LTS だけ | C32 |
| OpenTelemetry JS の Node の条件 | 未導入 | 最新（`sdk-node` 0.303.0・`auto-instrumentations-node` 0.85.0・`instrumentation-pino` 0.73.0）は `node >=22.15.0`。Node 20 を許す `sdk-node` の最後は 0.223.0（2026-10-06）。`auto-instrumentations-node` は 0.74.0 まで Node 20 を許すことを確認 | C33 |
| Node | 20（Docker の `node:20-slim`） | Node 20 は 2026-04 に EOL | — |
| OTel JS の OTLP の exporter | 未導入 | 1 回の送信を待つのは `OTEL_EXPORTER_OTLP_TIMEOUT`（既定 10000 ms）まで。429・502・503・504 などの一時的な失敗は、その時間の中で最大 5 回まで（初回を含む）、1 秒から 5 秒の間隔で再送する。`Retry-After` があればそれに従う。再送の回数と間隔は変えられない | C52 |
| OTel JS の診断のログ | 未導入 | `NodeSDK` は、`OTEL_LOG_LEVEL` が無いと診断のロガーを作らない。送信の失敗などの SDK の warn・error は、どこにも出ない | C52 |
| ECS のコンテナの依存（`dependsOn`） | — | 起動の依存は、止めるときに逆になる。アプリが Collector に依存していれば、アプリが先に止まり、その後で Collector が止まる | C53 |
| Collector の送信のキュー | — | 既定はメモリのキューで、Collector が止まると溜まっていた分は失われる。ディスクに置くキュー（`storage`）は、Collector が同じディスクで再起動したときに続きを送る仕組みで、止まるときに送り切るものではない | C50, C54 |
| Collector の `otlphttp` exporter | — | 既定で gzip で圧縮して送る | C55 |
| Collector の `memory_limiter` | — | `check_interval`（推奨 1 秒）ごとにメモリを測り、`limit_mib` を超えそうなら受け取りを断る。`spike_limit_mib` の既定は `limit_mib` の 20% | C56 |
| OTel の設定（環境変数） | — | `OTEL_SDK_DISABLED`・`OTEL_EXPORTER_OTLP_ENDPOINT`・`OTEL_EXPORTER_OTLP_HEADERS`・`OTEL_SERVICE_NAME`・`OTEL_RESOURCE_ATTRIBUTES`・`OTEL_TRACES_SAMPLER`（既定 `parentbased_always_on`）・`OTEL_{TRACES,METRICS,LOGS}_EXPORTER`（`none` でその signal を止める）を SDK が読む | C34 |
| `auto-instrumentations-node` | 未導入 | `node --require @opentelemetry/auto-instrumentations-node/register` で、アプリより先に読み込める。`OTEL_NODE_ENABLED_INSTRUMENTATIONS`・`OTEL_NODE_DISABLED_INSTRUMENTATIONS` で計装を絞れる | C35 |
| Lambda（コンテナイメージ） | — | コンテナイメージの関数には layer を付けられない。extension はイメージの `/opt/extensions` に入れる（LWA と同じ入れ方） | C36 |
| ECS（Fargate） | — | Collector はサイドカーのコンテナとして task definition に足す（AWS Distro for OpenTelemetry の例） | C37 |
| ClickStack | 未導入 | ローカル用の 1 コンテナ版（`clickstack-local`）に Collector・ClickHouse・UI が入る。UI は 8080、OTLP は 4317（gRPC）・4318（HTTP）。認証なし・設定は残らない。1 GB の RAM・1 コアを推奨 | C38 |
| Cloudflare Workers | — | 基盤がトレースとログを OTel の形で、外部の OTLP の送り先に出せる（wrangler の `observability.traces`・`observability.logs` の `destinations`。`head_sampling_rate` で間引く）。メトリクスを出す設定は見当たらない（未確認） | C39 |
| BullMQ 6 | 未導入（R の回答の後に調べた） | v5 からの破壊的な変更は、古い繰り返しジョブの API（`Queue.add` の `repeat`・`getRepeatableJobs` など）を消して Job Scheduler に寄せたこと。v6 は Redis に古い繰り返しジョブが残っているとエラーにする。このリポジトリのコードは `repeat`・`getRepeatableJobs`・`upsertJobScheduler` を使っていない（コード検索） | C40 |
| bullmq-otel のメトリクス | 未導入 | `new BullMQOtel({ enableMetrics: true })` で、ジョブの完了数・失敗数・処理時間（`bullmq.job.duration`）を記録する。キューの状態ごとのジョブ数（`bullmq.queue.jobs`）は `queue.recordJobCountsMetric()` を呼んだときに記録する | C41 |
| Next.js | 16.2.6 | `src/instrumentation.ts` の `register()` がサーバーの起動時に 1 回呼ばれる。`@vercel/otel` の `registerOTel` で計装する | C42 |
| `@vercel/otel` | 未導入 | 既定で fetch を計装する。trace の情報（W3C Trace Context）を付けて送るのは、既定では Vercel のデプロイの URL だけで、ほかの URL は `propagateContextUrls` に書く必要がある。`OTEL_SDK_DISABLED` が真なら何も登録しない。送り先は `OTEL_EXPORTER_OTLP_ENDPOINT` + `/v1/traces`（http/protobuf）。Node と Edge のどちらでも動く | C43 |
| winston | 3.19.0 | `@opentelemetry/instrumentation-winston` の対象は `>=1 <4`。pino と同じく `trace_id`・`span_id`・`trace_flags` を足す。Logs SDK に送るには `@opentelemetry/winston-transport` も要る | C44 |
| `@opentelemetry/instrumentation-runtime-node` | 未導入 | イベントループの遅れ・利用率、GC の時間、ヒープの使用量などのメトリクスを出す | C45 |
| OpenTelemetry Collector | 未導入 | `--config=env:<変数名>` で、設定の YAML をまるごと環境変数から読める。YAML の中の `${env:VAR}` も環境変数に置き換わる。`debug` exporter は `verbosity: basic` で件数だけを出す。contrib のイメージは Docker Hub（`otel/opentelemetry-collector-contrib`）と GHCR（`ghcr.io/open-telemetry/opentelemetry-collector-releases/opentelemetry-collector-contrib`）にある | C46, C47 |
| Node のリリースの予定 | — | 22: 2027-04-30 まで（Maintenance）、24: 2028-04-30 まで（2026-10-20 から Maintenance）、26: 2029-04-30 まで（2026-10-28 から Active LTS） | C48 |
| SDK のまとめて送る設定 | — | トレースは `OTEL_BSP_SCHEDULE_DELAY`（既定 5000 ms）ごとか `OTEL_BSP_MAX_EXPORT_BATCH_SIZE`（既定 512）件で送り、待てるのは `OTEL_BSP_MAX_QUEUE_SIZE`（既定 2048）件まで。メトリクスは `OTEL_METRIC_EXPORT_INTERVAL`（既定 60000 ms）ごとに、集計した値を送る | C49 |
| Collector のまとめて送る設定 | — | `batch` processor は既定で 8192 件か 200 ms で送る。exporter 側の `sending_queue` にも `batch` があり（既定は無効。`batch: {}` で 200 ms・8192 件）、同じ pipeline で両方を使うと起動時に警告が出る。`retry_on_failure` は既定で有効（5 秒から 30 秒の間隔、300 秒まで）。`batch` processor は非推奨になり、v0.160 から警告を出し、既定の配布物から外れる予定（RFC では v0.166）。ただし contrib 0.167.0 にはまだ入っていて、使うと非推奨の警告が出るだけ（PR 6 で起動して確かめた）。v0.166 からは exporter の `sending_queue.batch` が既定で有効になる。`debug` exporter は束ねず、受けたものをその場で出す | C50, C57 |
| Collector の tail sampling | — | `tail_sampling` processor は、トレースの最初の span を受けてから `decision_wait`（既定 30 秒）待ち、policy で残すかを決める。`decision_wait_after_root_received` で、root の span を受けた後の待ちを短くできる。メモリに持つのは `num_traces`（既定 50000）件までで、超えると古いトレースを決める前に捨てる。policy は `status_code`（`ERROR` を含むトレース）・`probabilistic`（trace ID を `hash_salt` で FNV-1a のハッシュにして割合で残す）・`ottl_condition`・`drop`（当たったトレースを捨てる）など。同じトレースの span がすべて同じ Collector に届かないと正しく決められない（複数の Collector なら `loadbalancing` exporter の層が要る）。v0.141 から、止まるときに決め終わっていないトレースも、届いた分で決めてから止まる（`drop_pending_traces_on_shutdown` で捨てる側にできる） | C58 |
| Collector の値の検査 | — | `redaction` processor は、span・ログ・メトリクスの属性と、ログの本文（文字列・map の中も）を検査する。`allow_all_keys: true` でキーを絞らずに、`blocked_values`（正規表現）に当たった値と `blocked_key_patterns` に当たったキーの値を伏せる。`allowed_keys` を空のまま `allow_all_keys` を false にすると、属性をすべて消す（fail closed）。`summary` で伏せた件数・キーを属性に足すか決める。`transform` processor は OTTL の `replace_pattern` などで属性を書き換える | C59, C60 |
| ログの送るレベルの絞り方 | — | `instrumentation-winston` は `logSeverity` で OTel に送るレベルを絞れる。`instrumentation-pino` のドキュメントには、送るレベルを絞る設定が無い（`disableLogSending` だけ）。SDK 側では、`LogRecordProcessor` の `onEmit` が `severityNumber` を読めるので、自作の processor で捨てられる。`LoggerProvider` の `LoggerConfigurator`（`minimumSeverity`）でも絞れるが experimental で、severity が無いログは絞られない | C29, C44, C51 |
| tsx の先読み | 4.21.0 | テストで確認: `tsx --require ./pre.ts main.ts` と `tsx watch --require ./pre.ts main.ts` では、`pre.ts` が同じプロセスで 2 回実行された（`main.ts` より前に 1 回、もう 1 回）。`tsx --import ./pre.ts main.ts` では 1 回だけで、`main.ts` より前だった。`node --require ./pre.js main.js`（JS）では 1 回だけで、`main.js` より前だった | テストで確認 |

<details><summary>ドキュメント・パッケージ（35 件）</summary>

| # | 場所 | 何が書いてあるか |
|---|---|---|
| C26 | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/instrumentation-express/README.md | 対象の express の版 |
| C27 | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/instrumentation-pg/README.md | 対象の pg の版 |
| C28 | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/instrumentation-ioredis/README.md | 対象の ioredis の版 |
| C29 | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/instrumentation-pino/README.md | log correlation・log sending と対象の版 |
| C30 | https://github.com/taskforcesh/bullmq/blob/master/docs/gitbook/guide/telemetry/traces.md、`node_modules/.pnpm/bullmq@5.78.0/.../interfaces/queue-options.d.ts:34`・`worker-options.d.ts:147` | `telemetry` の渡し方と trace の情報の受け渡し |
| C31 | `npm view bullmq-otel`（2026-12-29） | 版ごとの bullmq の条件 |
| C32 | https://github.com/open-telemetry/opentelemetry-js/blob/main/README.md | signal ごとの安定度、保守する Node の版 |
| C33 | `npm view @opentelemetry/sdk-node engines` などの版ごとの結果（2026-12-29） | 版ごとの Node の条件 |
| C34 | https://github.com/open-telemetry/opentelemetry-js/blob/main/experimental/packages/opentelemetry-sdk-node/README.md、https://opentelemetry.io/docs/languages/sdk-configuration/general/ | SDK が読む環境変数と既定値 |
| C35 | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/auto-instrumentations-node/README.md | `--require` での読み込みと計装の絞り方 |
| C36 | https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Application-Signals-Enable-LambdaMain.html、https://aws.amazon.com/blogs/compute/working-with-lambda-layers-and-extensions-in-container-images/ | コンテナイメージの Lambda と layer・extension |
| C37 | https://docs.aws.amazon.com/AmazonECS/latest/developerguide/application-metrics-cloudwatch.html | ECS の task definition に Collector のサイドカーを足す例 |
| C38 | https://github.com/clickhouse/clickstack/blob/main/LOCAL.md、https://github.com/clickhouse/clickstack/blob/main/DEPLOY.md | ローカル用のイメージ・ポート・必要な資源 |
| C39 | https://developers.cloudflare.com/workers/observability/opentelemetry-export | Workers のトレース・ログの OTLP への書き出し |
| C40 | https://github.com/taskforcesh/bullmq/blob/master/docs/gitbook/guide/migrations/migrate-from-v5-to-v6.md | v5 から v6 への移行 |
| C41 | https://github.com/taskforcesh/bullmq/blob/master/docs/gitbook/guide/telemetry/metrics.md | bullmq-otel のメトリクス |
| C42 | https://github.com/vercel/next.js/blob/v16.4.5/docs/01-app/02-guides/instrumentation.mdx、https://github.com/vercel/next.js/blob/v16.4.5/docs/01-app/02-guides/open-telemetry.mdx | Next.js の instrumentation と OTel |
| C43 | https://github.com/vercel/otel/blob/main/packages/otel/README.md、https://github.com/vercel/otel/blob/main/packages/otel/src/sdk.ts | `registerOTel` の設定と送り先の決め方 |
| C44 | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/instrumentation-winston/README.md | winston の log correlation・log sending |
| C45 | https://github.com/open-telemetry/opentelemetry-js-contrib/blob/main/packages/instrumentation-runtime-node/README.md | ランタイムのメトリクスの一覧 |
| C46 | https://github.com/open-telemetry/opentelemetry-collector/blob/main/confmap/provider/envprovider/README.md、https://github.com/open-telemetry/opentelemetry-collector/blob/main/exporter/debugexporter/generating-example-output.md | 設定を環境変数から読む、debug exporter |
| C47 | https://github.com/open-telemetry/opentelemetry-collector-releases/blob/main/distributions/otelcol-contrib/.goreleaser.yaml | contrib のイメージの置き場所 |
| C48 | https://raw.githubusercontent.com/nodejs/Release/main/schedule.json | Node の各版のサポート期間 |
| C49 | https://opentelemetry.io/docs/specs/otel/configuration/sdk-environment-variables/ | SDK のまとめて送る設定の環境変数と既定値 |
| C50 | https://github.com/open-telemetry/opentelemetry-collector/blob/main/processor/batchprocessor/README.md、https://github.com/open-telemetry/opentelemetry-collector/blob/main/exporter/exporterhelper/README.md | Collector の batch processor、exporter の sending_queue・retry_on_failure |
| C51 | https://github.com/open-telemetry/opentelemetry-js/blob/main/packages/sdk-logs/README.md、https://github.com/open-telemetry/opentelemetry-js/blob/main/packages/sdk-logs/src/LogRecordProcessor.ts | `LogRecordProcessor` の interface、`LoggerConfigurator` の `minimumSeverity`、`BatchLogRecordProcessor` の既定値（1000 ms・512 件・2048 件） |
| C52 | https://github.com/open-telemetry/opentelemetry-js/blob/main/experimental/packages/exporter-trace-otlp-proto/README.md、https://github.com/open-telemetry/opentelemetry-js/blob/main/experimental/packages/opentelemetry-sdk-node/README.md | OTLP の exporter の timeout と再送、`OTEL_LOG_LEVEL` |
| C53 | https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters-managed-instances.html | `dependsOn` は止めるときに逆になる |
| C54 | https://github.com/open-telemetry/opentelemetry-collector/blob/main/processor/queuebatchprocessor/README.md | メモリのキューは Collector が止まると失われる。`storage` で置くキュー |
| C55 | https://github.com/open-telemetry/opentelemetry-collector/blob/main/exporter/otlphttpexporter/README.md | `otlphttp` の既定の gzip |
| C56 | https://github.com/open-telemetry/opentelemetry-collector/blob/main/processor/memorylimiterprocessor/README.md | `memory_limiter` の設定 |
| C57 | https://github.com/open-telemetry/opentelemetry-collector/blob/main/docs/rfcs/batching-migration.md、https://github.com/open-telemetry/opentelemetry-collector/blob/main/exporter/debugexporter/documentation.md | `batch` processor の非推奨と外れる版、exporter の束ねが既定で有効になる版、`debug` exporter が束ねないこと |
| C58 | https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/processor/tailsamplingprocessor/README.md、https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/CHANGELOG-API.md（v0.141.0） | `tail_sampling` の設定・policy・Collector を増やすときの条件、止まるときの決め方 |
| C59 | https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/processor/redactionprocessor/README.md、https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/processor/redactionprocessor/processor.go | `redaction` の設定、ログの本文も検査すること |
| C60 | https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/main/processor/transformprocessor/README.md | `transform` の `replace_pattern` |

</details>

### 未確認のこと

- **Cloudflare Workers の上で、Node の OTel SDK の自動計装が動くか。** 動かないと推測している（`--require` で読み込み時にモジュールへ計測を差し込む仕組みを前提にしており、Workers の実行環境ではモジュールの読み込み方が違うため）。api を Workers で動かす方法そのものがまだ決まっていないので、確かめられない
- **Lambda で OTel SDK を起動したときに、コールドスタートがどれだけ延びるか。** 実際の Lambda でしか測れない
- **`auto-instrumentations-node` で Node 20 を許す最後の版。** 0.74.0 までは確認した
- **Cloudflare Workers がメトリクスを OTLP で出せるか。** 見たドキュメントにはトレースとログしか無かった
- **HTTP のメトリクス（`http.server.request.duration`）に、Express のルート（`http.route`）が入るか。** 実装して ClickStack で見るまで確かめられない
- **pino の log sending で OTel に送るログが、pino の `redact` を通った後のものか。** 実装してから、`password` を含むログを送って確かめる
- **Collector が SIGTERM で止まるとき、メモリのキューに残った分を送り切ってから止まるか。** 見たドキュメントには、ディスクに置くキューを送り切らないことしか書いていなかった。送り先を決めて有効にするときに、送り先を止めた状態でタスクを止めて確かめる

## 質問

Node・BullMQ などの版は、すべて上げてよい（2026-12-29 の回答）。ローカルの ClickStack と api のポートがぶつかるなら、api を 8000 などに変えてもよい（同じ回答）。

### R1. 最初に使う送り先は決まっているか

アプリ側は送り先に依らず同じ作りにできるが、AWS の環境に何を足すか（Collector の書き出し先・API キーの secret）は送り先で変わる。

- a. まだ決めない（ローカルの ClickStack で見られるところまで作り、AWS の環境からは送らない）
- b. ClickStack（ClickHouse Cloud の Managed ClickStack か、自前で立てる）
- c. Datadog
- d. New Relic
- e. AWS の X-Ray・CloudWatch（AWS Distro for OpenTelemetry の Collector から送る）

**回答**: a（2026-12-29）

### R2. dev・prd の ECS に、今回 Collector（サイドカー）まで入れるか

サイドカーを足すと、task definition のコンテナが 2 つになる。cron の deploy は `containerDefinitions[0]` の image を書き換えているので、コンテナの並び順も決まりにする必要がある（C21）。R1 が a なら、送り先が無いので入れる意味が薄い。

- a. 今回入れる
- b. 今回はアプリとローカルまで。AWS の環境は送り先が決まってから

**回答**: a（2026-12-29）。コンテナの並び順は推奨（アプリを先頭）でよい

### R3. min（Lambda）の api は、今回の対象にするか

Lambda はレスポンスを返すと実行環境が凍結されるので、トレース・ログの送出にも EventTracker と同じ flush が要る（C17）。Collector を挟むなら extension をイメージに入れる（C36）。api を Cloudflare に移すと、この作り込みは使わなくなる。Workers では基盤がトレースとログを OTLP で出す（C39）が、Node の SDK の自動計装は動かないと推測している（未確認のこと）。

- a. 今回は対象外（min では OTel を切っておく）。Cloudflare に移すかが決まってから考える
- b. 今回の対象にし、Lambda の中から OTLP で直接送る（レスポンスの前に flush する）
- c. 今回の対象にし、Collector の extension をイメージに入れる

Cloudflare に移す時期の見込みがあれば、あわせて教えてほしい。

**回答**: a（2026-12-29）。移す時期の見込みは回答なし

### R4. web・admin（Next.js）は、今回の対象にするか

`cloudflare-frontend` で web・admin を Cloudflare Workers（OpenNext）に移す設計がある。Workers に移ると、Next.js のサーバー側の計装は Node の SDK ではなく Workers の機能で出すことになる（R3 と同じ事情）。

- a. 今回は対象外（api・worker・cron だけ）
- b. 今回の対象にする

**回答**: b（2026-12-29）。その後、a に変更（2026-12-29。web・admin のデプロイ先が Vercel でなくなる可能性があるため）

### R5. メトリクスで、最初に見たいものは何か

HTTP・DB・Redis の数と所要時間は、自動計装でトレースから取れる（送り先によってはトレースからメトリクスを作る）。ジョブとキューの数は、自前で計測するコードが要る。

- a. 自動計装で取れるもの（HTTP のリクエスト数・エラー率・レイテンシ、DB・Redis の所要時間）と、Node のランタイムのメトリクス（メモリ・イベントループの遅れ）だけ
- b. a に加えて、ジョブの処理数・失敗数・キューの滞留（待っているジョブの数）
- c. b に加えて、業務の数（ログイン数・メモの作成数など）

アラート（しきい値を超えたら通知する）は送り先の機能なので、R1 で送り先が決まるまで作らない想定でよいかも教えてほしい。

**回答**: a・b・c すべて（2026-12-29）。アラートについては回答なし（R1 が a なので、作らない前提で設計する）

2026-12-29 に c を取り下げた。業務の数は ClickHouse の行動イベントを集計して見る（2-design.md の D2 の回答）
