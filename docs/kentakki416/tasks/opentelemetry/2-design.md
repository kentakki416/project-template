# 設計 — OpenTelemetry による計装

前提: [1-research.md](1-research.md)

## 設計

### 全体像

アプリは OTel の SDK で計装し、OTLP（HTTP）で **同じホストの 4318 番** に送る。そこに何がいるかを環境ごとに変え、アプリのコードは変えない（要件 2）。

| 環境 | 4318 番にいるもの | その先 |
|---|---|---|
| ローカル | ClickStack（`docker-compose.yaml` のコンテナ） | ClickStack の中の ClickHouse に入り、UI で見る |
| dev・prd・min（ECS） | 今はなし。module のフラグで Collector のサイドカーを足せる（D6 の回答 c で、どの環境も無効） | 送り先を決めたら、Collector の設定に送り先を書いてフラグを有効にする（「送り先を決めたときにすること」） |
| min（Lambda の api） | なし | OTel の SDK を起動しない（要件 10） |

```mermaid
flowchart LR
    subgraph local["ローカル"]
        lapi["api"] -- "OTLP" --> cs["ClickStack<br/>（Collector・ClickHouse・UI）"]
        lworker["worker"] -- "OTLP" --> cs
        lcron["cron"] -- "OTLP" --> cs
        lapi -- "ジョブ + trace の情報" --> lworker
    end
    subgraph aws["ECS の 1 タスク（Collector を有効にしたとき）"]
        app["アプリのコンテナ<br/>（containerDefinitions[0]）"] -- "OTLP<br/>localhost:4318" --> col["Collector のサイドカー"]
        app -- "stdout（今のまま）" --> cwl[("CloudWatch Logs")]
        col -- "exporter（送り先）" --> vendor["ClickStack・Datadog・New Relic など"]
    end
```

### 起動するかどうか

アプリの SDK は、**`OTEL_EXPORTER_OTLP_ENDPOINT` が設定されていて、`OTEL_SDK_DISABLED` が `true` でないときだけ** 起動する（要件 3）。起動しなければ、`@opentelemetry/api` の呼び出し（メトリクスの記録、bullmq-otel の span）は何もしない。

- 起動しないときは、SDK・exporter・計装のモジュールを `require` しない。min の Lambda のコールドスタートを延ばさないため
- `OTEL_EXPORTER_OTLP_ENDPOINT`・`OTEL_SDK_DISABLED`・`TELEMETRY_LOG_LEVEL` は各 app の `env.ts` で検証する。サンプリングなど、ほかの `OTEL_*` は SDK が `process.env` から直接読む（標準の変数なので `env.ts` には書かず、`packages/otel/README.md` に一覧を置く）

### `@repo/otel`（新しく作る package）

`packages/otel` に、Node の SDK の起動と終了だけを置く。OTel という技術の名前の package で、業務の判定は持たない（CLAUDE.md の「packages/ の決まり」の 1・2）。

| export | すること |
|---|---|
| `startTelemetry({ endpoint, sdkDisabled, serviceName, serviceVersion, exportLogLevel })` | 「起動するかどうか」の条件（`endpoint` があり、`sdkDisabled` でない）を満たすときだけ `NodeSDK` を起動する。2 回目以降の呼び出しは何もしない。条件を 3 つの app に書き写さないよう、判定はここに置く |
| `isTelemetryStarted()` | SDK を起動したかを返す。worker が、キューの滞留の記録を動かすかを決めるのに使う |
| `shutdownTelemetry()` | 送り残しを送り切ってから SDK を止める。起動していなければすぐ返る。上限（5 秒）を過ぎたら、`diag.warn` を残して待つのをやめる。reject しない |

`NodeSDK` に渡すもの:

| 項目 | 中身 |
|---|---|
| exporter | トレース・メトリクス・ログとも OTLP の http/protobuf（`@opentelemetry/exporter-{trace,metrics,logs}-otlp-proto`） |
| 計装 | `http`・`undici`（Node の fetch）・`express`・`pg`・`ioredis`・`pino`・`winston`・`runtime-node` を個別の package で入れる。`auto-instrumentations-node` は使わない（`fs`・`dns`・`net` などの使わない計装まで入り、イメージと起動時間が増えるため） |
| resource | `service.name` は引数、`service.version` は引数（値があるときだけ。「`service.version`」の節）、`deployment.environment.name` は `OTEL_RESOURCE_ATTRIBUTES`（Terraform・`.env.local` が渡す）。ECS のタスクの情報は `@opentelemetry/resource-detector-aws` の ECS の detector で足す |
| まとめて送る設定 | SDK の既定のまま（「まとめて送る設定」の節） |
| ログの絞り込み | ログの processor を自作し、`NodeSDK` の `logRecordProcessors` に渡す。`onEmit` で `severityNumber` を見て、`TELEMETRY_LOG_LEVEL`（既定 `warn`）以上のものだけを `BatchLogRecordProcessor` に渡し、ほかは捨てる（D9）。SDK の `LoggerConfigurator` の `minimumSeverity` は experimental なので使わない |

`pg` の計装は SQL の文だけを記録し、パラメータの値は記録しない（`enhancedDatabaseReporting` を有効にしない）。メモの本文などが span に入らないようにするため。

`@opentelemetry/api` は、`@repo/otel`・`@repo/queue` で同じ版にそろえ、workspace に 1 つだけ入るようにする。SDK は起動時に api の global に自分を登録し、版がずれて api が 2 つ入ると、片方からの記録が SDK に届かず黙って捨てられるため。ほかの `@opentelemetry/*` も、同じ時期の版をまとめて上げる（`sdk-node` などは 0.x で、版の間で破壊的な変更がある）。

### 各 app での読み込み

自動計装は、`express`・`pg` などより先に SDK を起動しないと効かない。各 app に `src/instrumentation.ts` を置き、本体より先に読み込む。

| 場面 | 読み込み方 |
|---|---|
| コンテナ（api・worker・cron の Dockerfile の runner） | `ENV NODE_OPTIONS="--require ./dist/instrumentation.js"`。CMD を上書きして別の task を動かしても効くように、CMD ではなく `NODE_OPTIONS` に置く |
| ローカル（`pnpm dev` と cron の task のスクリプト） | `tsx watch --import ./src/instrumentation.ts src/index.ts`。`--require` だと `instrumentation.ts` が 2 回実行される（1-research.md の tsx の先読み） |

`instrumentation.ts` は `env.ts` を読み、`startTelemetry({ endpoint, sdkDisabled, serviceName: "api", exportLogLevel })` を呼ぶだけにする（worker は `"worker"`、cron は `"cron"`）。`env.ts` は zod しか読まないので、計装より先に読み込まれても困らない。

終わり方は、今のそれぞれの終わり方の、`process.exit` の直前に `shutdownTelemetry()` を足す。

| app | 足す場所 |
|---|---|
| api | `shutdown`（SIGTERM・SIGINT）、`uncaughtException`、`unhandledRejection` |
| worker | `setupGracefulShutdown` の、接続を閉じた後 |
| cron | `runTask` の、task が終わって DB を閉じた後（成功・失敗とも）と、`exitOnSignal`。cron は 1 回で終わるので、ここで送り切らないと最後のバッチが失われる |

ECS の停止の猶予（`stopTimeout`）は設定しておらず、既定の 30 秒になる。送り切りの 5 秒は、処理中のリクエスト・ジョブを待った後に足されるので、worker の 1 ジョブの処理時間は、今より 5 秒短い 25 秒に収める。

### 送るもの

| signal | 何を | どう取るか |
|---|---|---|
| トレース | HTTP の受け・送り、Express のルート、Postgres・Redis・ClickHouse（HTTP）の呼び出し、ジョブの積み・処理 | 自動計装と bullmq-otel |
| ログ | 今のログ（pino・winston）に `trace_id`・`span_id` を足す。OTLP で送るのは warn・error だけ（要件 14） | pino・winston の計装（log correlation と log sending）と、`@repo/otel` のレベルの絞り込み（D9）。console・silent のロガーは対象外 |
| メトリクス（自動） | HTTP の数・所要時間、Node のランタイム（イベントループの遅れ・ヒープ・GC） | `http`・`runtime-node` の計装 |
| メトリクス（ジョブ） | ジョブの完了数・失敗数・処理時間、キューの状態ごとのジョブ数 | bullmq-otel の `enableMetrics` と `recordJobCountsMetric()` |
| メトリクス（業務） | 取らない。ログイン数・メモの作成数は、ClickHouse の行動イベントを集計して見る（D2 の回答 d） | ログインは行動イベント `user_logged_in` として送出する（D3） |

**stdout のログは今のまま残す。** 送り先が決まるまで（R1 が a）、AWS でログが残るのは CloudWatch Logs だけだから。送り先が決まったときに、CloudWatch Logs をやめるかを決める（「やらないこと」）。

`requestId` も今のまま残す。SDK を起動しない環境（既定）では `trace_id` が無いので、ログをリクエストごとにまとめるのは `requestId` だけになるため。

### まとめて送る設定

送るのは「アプリ → Collector（ローカルは ClickStack）」と「Collector → 送り先」の 2 段で、段ごとに別の設定で束ねる。どちらもアプリのコードには書かず、env と Collector の設定で変える。

| 段 | signal | 束ね方と、決める設定 | 今回の値 |
|---|---|---|---|
| アプリ → Collector | トレース | SDK の BatchSpanProcessor。`OTEL_BSP_SCHEDULE_DELAY`（既定 5000 ms）ごとか、`OTEL_BSP_MAX_EXPORT_BATCH_SIZE`（既定 512）件たまったら送る。待てるのは `OTEL_BSP_MAX_QUEUE_SIZE`（既定 2048）件までで、超えた分は捨てる | SDK の既定 |
| アプリ → Collector | ログ | SDK の BatchLogRecordProcessor。`OTEL_BLRP_SCHEDULE_DELAY`（既定 1000 ms）ごとか、`OTEL_BLRP_MAX_EXPORT_BATCH_SIZE`（既定 512）件たまったら送る。待てるのは `OTEL_BLRP_MAX_QUEUE_SIZE`（既定 2048）件まで。束ねる前に、warn より下のログを捨てる（D9） | SDK の既定 |
| アプリ → Collector | メトリクス | 1 件ずつは送らない。カウンタは足し算、ヒストグラムは区間ごとの数として、アプリのメモリで集計する。`OTEL_METRIC_EXPORT_INTERVAL`（既定 60000 ms）ごとに、その時点の集計を送る | SDK の既定 |
| Collector → 送り先 | 3 つとも | 送り先の exporter の `sending_queue`。`batch: {}` で 200 ms か 8192 件で束ね、`retry_on_failure`（既定で有効。5 秒から 30 秒の間隔で 300 秒まで）で再送する。v0.166 から `batch` は既定で有効だが、版で既定が変わらないよう設定に書く | 送り先を決めたときに、送り先の受け取りの上限と課金に合わせて決める |

- 1 段目は「`localhost` に早く渡し、アプリのメモリを使いすぎない」ための設定、2 段目は「送り先に合わせて束ね、失敗したら再送する」ための設定と、役割を分ける。1 段目を送り先に合わせて変えることはない
- 1 段目で待てる件数を超えた分は捨てる。観測のためにアプリのメモリを使い切らないため（要件 7）
- Collector では `batch` processor を使わず、exporter の `sending_queue` の `batch` で束ねる。`batch` processor は非推奨で、既定の配布物から外れる予定（contrib 0.167.0 にはまだあり、使うと警告が出る）。同じ pipeline で両方を使うと警告も出る（1-research.md の Collector のまとめて送る設定）
- テンプレートの既定の `debug` exporter は束ねない（受けたものをその場で出す）。束ねるのは、送り先の exporter に替えたときから
- ローカルは ClickStack の中の Collector が受けるので、2 段目は ClickStack の設定のまま

### アプリ → Collector の送り方

通信は「アプリ → Collector → 送り先」の一方向で、Collector からアプリへ送るものは無い。

```mermaid
sequenceDiagram
    participant app as アプリ（SDK）
    participant col as Collector（サイドカー）
    participant dst as 送り先
    Note over app: span・ログ・メトリクスをメモリに溜める
    app->>col: OTLP（localhost:4318）。5 秒・1 秒・60 秒ごと
    col-->>app: 受け取った（失敗なら一時的な失敗を返し、SDK が再送）
    col->>dst: 束ねて送る（https・gzip）
    Note over col,dst: 失敗したら 300 秒まで再送
    Note over app,col: タスクを止めるとき
    app->>app: SIGTERM（アプリが先）
    app->>col: 残りを送り切る（5 秒まで）
    col->>col: SIGTERM（アプリが止まった後）
    col->>dst: 残りを送る（stopTimeout の 30 秒まで）
```

| 項目 | 決めたこと |
|---|---|
| 送り先の URL | `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`。SDK が signal ごとに `/v1/traces`・`/v1/metrics`・`/v1/logs` を足す。ローカルは ClickStack のコンテナの 4318 番に届く |
| 形式 | OTLP の http/protobuf |
| 暗号化・認証 | しない。同じタスクのコンテナは同じネットワークを使い（`awsvpc`）、Collector の receiver は `localhost:4318` だけで待つので、タスクの外からは届かない |
| 圧縮 | 設定しない（`OTEL_EXPORTER_OTLP_COMPRESSION` を渡さない）。`localhost` なので、通信量よりアプリの CPU を節約する |
| 1 回の送信の待ち時間と再送 | SDK の既定。1 回の送信を 10 秒まで待ち、その中で一時的な失敗を 5 回まで再送する（変えられない） |
| Collector が起動していない・落ちている | 送信が失敗し、その分は捨てる。送信はリクエスト・ジョブとは別に動くので、アプリは止まらず遅れもしない（要件 7）。`dependsOn` の `START` はコンテナの起動までしか待たないので、起動の直後の送信は失敗しうるが、再送で吸収する |
| Collector が受け取りを断る（`memory_limiter`） | 一時的な失敗として返り、SDK が再送する。再送しきれなければ捨てる |
| 送信の失敗に気づく方法 | `OTEL_LOG_LEVEL=warn` で、SDK の warn・error を stdout・stderr に出す（D10 の回答 a）。AWS では CloudWatch Logs に残る |
| 終了時 | `shutdownTelemetry` が 5 秒まで送り切りを待つ。ECS は `dependsOn` の逆の順に止めるので、アプリが先に止まり、アプリの最後の送信を Collector が受け取ってから Collector が止まる |

### Collector → 送り先の送り方

今回は送り先が無い（D6 の回答 c）ので、作るのはテンプレートの既定（`debug` exporter）だけ。送り先を決めたときの送り方を、ここで決めておく。

| 項目 | 決めたこと |
|---|---|
| 経路 | dev・prd は private subnet から NAT Gateway を通ってインターネットへ、min はタスクの public IP から出る。どちらも `ecs` の security group が外向きを許しているので、ネットワークの設定は変えない |
| 形式 | 送り先が OTLP を受けるなら `otlphttp`（https）。Datadog のように独自の受け口なら、contrib の専用の exporter |
| 圧縮 | gzip（`otlphttp` の既定）。NAT Gateway は通った量で課金されるので、量を減らす |
| 認証 | API キーを Secrets Manager に置き、ECS の `secrets` で Collector のコンテナの env にだけ渡し、設定の中で `${env:<変数名>}` で読む。アプリのコンテナには渡さない |
| 束ね方 | exporter の `sending_queue` の `batch`（「まとめて送る設定」） |
| 間引き | トレースは `tail_sampling` で、エラーを含むものを残し、ほかを割合で間引く（「トレースの間引き」）。ログ・メトリクスは間引かない |
| 送り先に出す値 | `redaction`・`transform` で、個人情報と秘密を伏せてから送る（「送り先に個人情報を出さない」） |
| 送り先が失敗したとき | `retry_on_failure` の既定（5 秒から 30 秒の間隔で、300 秒まで）で再送する。その間はメモリのキュー（既定 1000 リクエスト）に溜め、溢れた分は捨てる（`block_on_overflow: false`。アプリからの受け取りを止めない） |
| メモリ | `memory_limiter` は `check_interval: 1s`、`limit_mib: 100`、`spike_limit_mib` は既定（20%）。超えそうなら受け取りを断る |
| 終了時 | アプリが止まった後に SIGTERM を受け、ECS の `stopTimeout`（既定 30 秒）の中で止まる。`tail_sampling` が決め終わっていないトレースは、届いた分で決めてから止まる（v0.141 からの既定）。キューに残った分を送り切ってから止まるかは未確認（1-research.md の未確認のこと）。送り先を有効にするときに確かめる |
| キューをディスクに置くか | 置かない。Fargate のディスクはタスクと一緒に消え、次のタスクが続きを送れないため（「やらないこと」） |
| Collector の送信の失敗に気づく方法 | Collector の stdout（CloudWatch Logs の `otel-collector` の stream）に失敗のログが出る。Collector 自身のメトリクスはどこにも送らない（「やらないこと」） |

### トレースの間引き（Collector の tail sampling）

ECS では、アプリの SDK は間引かずに全部のトレースを Collector に送り、Collector の `tail_sampling` で間引く（D11）。SDK で間引くと、リクエストの始まりで残すかを決めるので、エラーになったトレースも同じ割合で捨ててしまうため。ローカルは間引かない（ClickStack に全部入る）。

| policy | 中身 |
|---|---|
| ヘルスチェックを捨てる（`drop`） | HTTP の受けの path が `/api/health` か `/api/health/` で始まるトレースを、ほかの policy に当たっても捨てる（D13）。ALB は `/api/health` を定期的に呼び、`/api/health/ready` は DB・Redis の span も作るので、span ではなくトレースごと捨てる。属性の名前（`url.path` か `http.target` か）は PR 6 で ClickStack のデータを見て決める |
| エラーを残す（`status_code`） | `ERROR` の span を 1 つでも含むトレースを残す。HTTP の受けの 5xx、pg・ioredis・外への HTTP の失敗、ジョブの失敗が `ERROR` になる |
| 割合で残す（`probabilistic`） | ほかのトレースを `traces_sampling_percentage`（dev 100、prd 10）% 残す。`hash_salt` を全サービスで同じ値にし、api と worker のサイドカーが同じトレースを残すようにする |

| 項目 | 決めたこと |
|---|---|
| 待つ時間 | `decision_wait` は既定の 30 秒。worker の 1 ジョブは 25 秒以内に収める決まりなので、ジョブの最後でエラーになっても間に合う。`decision_wait_after_root_received` を短く（1 秒）し、root の span（api の HTTP の受け）が届いたトレースはすぐ決める。api のトレースをメモリに 30 秒持たないため |
| メモリ | `num_traces` を既定（50000）より小さくし、`memory_limiter` の 100 MiB に収める。値は PR 6 で動かして決める。超えると古いトレースを決める前に捨てる |
| 止まるとき | 決め終わっていないトレースも、届いた分で決めてから止まる（Collector の既定）。cron のように短いタスクのトレースも失われない |
| タスクをまたぐトレース | サイドカーは自分のタスクの span しか見ない。api → worker のトレースで worker 側だけがエラーになると、worker の span は残るが、api の span は割合（prd 10%）でしか残らない。エラーでないトレースは、両方のサイドカーで同じ `hash_salt` を使うので、そろって残るか、そろって捨てられる |
| エラーのログだけのとき | `logger.error` を出しても、span が `ERROR` でなければ（例外を受け止めて 200 を返すなど）、トレースは割合でしか残らない。ログは間引かずに送るので、ログの `trace_id` からトレースを探すと見つからないことがある |
| アプリの負荷 | SDK で間引かないので、アプリは全部のトレースを作って送る。手元の負荷試験（PR 3）では、軽いエンドポイントで 1 割に間引いたときの約 8.9k req/s が、全部送ると約 7k req/s になった |

### 送り先に個人情報を出さない

アプリと Collector の 2 段で伏せる（D11・D12）。

| 段 | どこで | 何を伏せるか | PR |
|---|---|---|---|
| 1 | `@repo/otel` の ioredis の計装 | Redis の span の `db.query.text` に、コマンドの名前だけを残す。既定では `EVALSHA` などの引数を全部残し、BullMQ のジョブの中身と、失敗したジョブのエラーのメッセージ・stack が入る。キーだけを残す形は、ユーザー名を使わない `AUTH` で最初の引数がパスワードになるので採らない。pg の計装は、既定でパラメータの値を残さない | 4 |
| 1 | `@repo/logger` | ログの message・metadata・エラーの message と stack の文字列のうち、email・JWT・Bearer トークン・カード番号（Luhn の検査に通るもの）に当たる部分を `[REDACTED]` にする。キーの名前で伏せる今の仕組み（`REDACT_KEYS`）はそのまま残す。stdout と OTLP の両方に効く | 8 |
| 2 | Collector の `redaction` | span・ログ・メトリクスの属性とログの本文の値を、email・JWT・Bearer トークン・カード番号の正規表現で伏せる。キーの名前（`password`・`token`・`secret`・`authorization`・`cookie` を含むもの）でも伏せる | 6 |
| 2 | Collector の `transform` | 外への HTTP の span の `url.full` から、クエリ文字列を消す（トークンが入りうる） | 6 |

- 1 段目はアプリの中なので、Collector を通らないローカル（ClickStack に直接送る）と stdout（CloudWatch Logs）にも効く。2 段目は、計装が作る span（pg のエラーの message、外への HTTP の URL など）のように、logger を通らない値にも効く
- Collector の正規表現（RE2）では Luhn の検査ができないので、カード番号は主なブランドの先頭の数字・桁数・語の境界で絞る。それでも 16 桁などの数字の ID を伏せることがあるが、観測のデータが読みにくくなるだけで、何も壊れない
- 電話番号・10 桁以上の数字は伏せない。ID や時刻（ミリ秒の epoch は 13 桁）まで伏せてしまうため（D12）
- drizzle は失敗したクエリのパラメータをエラーの message に入れるので、1 段目ではエラーの message と stack も検査する

### `service.version`

どの版で起きたかを見分けるため、resource に `service.version`（デプロイしたイメージのタグ。コミットの SHA の先頭 12 桁）を付ける（D11）。

| 項目 | 決めたこと |
|---|---|
| 値の渡し方 | deploy の workflow（dev・prd・min）が、イメージのタグと同じ値を `docker buildx build --build-arg SERVICE_VERSION=<タグ>` で渡し、api・worker・cron の Dockerfile の runner が `ENV SERVICE_VERSION` に入れる。イメージとタグが必ず一致する |
| 読み方 | 各 app の `env.ts` で `SERVICE_VERSION`（任意）を読み、`startTelemetry` の `serviceVersion` に渡す。`@repo/otel` は値があるときだけ resource に `service.version` を付ける。`OTEL_RESOURCE_ATTRIBUTES` に `service.version` があれば、そちらが勝つ（env の detector を最後に置いているため） |
| ローカル | 値が無いので付けない |
| Docker のキャッシュ | `ARG` は runner の最後（`CMD` の前）に置く。値がデプロイごとに変わるので、それより後の層だけがキャッシュから外れる |

| 採らなかった案 | 理由 |
|---|---|
| `OTEL_RESOURCE_ATTRIBUTES` に入れる | この env は Terraform の task definition が渡し、Terraform はデプロイしたイメージのタグを知らない |
| deploy の workflow が task definition の env を書き換える | api・worker と cron で task definition の書き換え方が違い、3 つの workflow で両方の書き換え方を直すことになる。イメージに入れれば、どの起動のしかたでも同じ値になる |

### デプロイの順番

| 場面 | 順番の依存 | 扱い |
|---|---|---|
| タスクの中（アプリと Collector） | Collector を先に起動し、アプリを先に止める | `dependsOn` で決まる（「AWS（ECS の Collector のサイドカー）」「アプリ → Collector の送り方」） |
| PR 2（BullMQ 6） | deploy は worker → api の順なので、v6 の worker が v5 の api の積んだジョブを処理する。戻すときは逆に、v5 の worker が v6 の api の積んだジョブを処理する | 両方の組み合わせを PR 2 で確かめる |
| PR 4（bullmq-otel） | 入れ替わりの間は、telemetry の無い worker が telemetry つきのジョブを処理する（逆もある） | どちらの順でも壊れない。入れ替わりの間のトレースはつながらないだけ。PR 4 で確かめる |
| PR 5（`user_logged_in`） | api が先に新しいイベント名を積む | worker はイベント名を検証せず、ClickHouse の `event_name` カラムは `String` なので、どちらの順でもよい |
| PR 1・3 | なし | 計装は env が無いと起動しないので、AWS では何も変わらない |
| PR 6（Collector の module） | `enabled = false` なら task definition に差分が出ないので、順番は無い | 差分が出ないことを `terraform plan` で確かめる（差分が出ると、cron が `:latest` のイメージで動く） |
| 送り先を決めて有効にするとき | `terraform apply` → deploy の順で、間に cron を走らせない | 「送り先を決めたときにすること」の 4 |

デプロイで古いタスクが止まるときは、次の順になる（1-research.md の deploy で古いタスクが止まるとき）。新しいタスクは先に起動しているので、止まるのを待ってから作り直すのではない。

1. ALB が古いタスクを target から外し、新しいリクエストを送らなくなる。送り済みのリクエストは draining の間（既定 300 秒）に終わる
2. ECS がアプリに SIGTERM を送る。api は残りのリクエストを待ち、DB・Redis を閉じ、溜めたトレース・ログ・メトリクスを Collector に送り切って（5 秒まで）終わる。worker は ALB が無いのですぐに SIGTERM を受け、処理中のジョブを待ってから同じように終わる（まだ取っていないジョブは Redis に残り、新しいタスクが処理する）
3. アプリが止まった後、ECS が Collector に SIGTERM を送る。Collector は溜めた分を送り先に送って止まる
4. SIGTERM から 30 秒（`stopTimeout`）を過ぎたコンテナは SIGKILL で止まる

観測のデータは、次のときに失われうる。どれも要件 7（観測の失敗でアプリを止めない）と冪等性の観点（観測のデータは欠落してもよい）の範囲として受け入れる。

- アプリの送り切りが 5 秒を超えたとき
- Collector が止まるときに送り先が落ちていて、30 秒の中で送り直しきれないとき
- Collector がメモリのキューを送り切ってから止まるかは未確認（1-research.md の未確認のこと）

### 負荷

- **送る回数は少ない。** トレースは 5 秒ごと（か 512 件ごと）、ログは warn・error があるときだけ 1 秒ごと、メトリクスは 60 秒ごとに、まとめて `localhost` に送る。1 プロセスから数秒に 1 回ほどの HTTP リクエストになる
- **負荷のほとんどは、送ることではなく記録すること。** リクエストごとに span を作る処理（計装の差し込み・属性・context の受け渡し）と、送る前の protobuf への変換が主になる。トレースは Collector で間引く（「トレースの間引き」）ので、アプリはすべてのリクエストで span を記録して送る。メトリクスはすべてのリクエストで数えるが、メモリの上の足し算だけ
- **メモリは上限で抑える。** 送り待ちは 2048 件まで（「まとめて送る設定」）。メトリクスの属性には、値の種類が多いもの（`userId`・URL の生のパスなど）を入れない。値の組み合わせごとにメモリに集計を持つため
- **Collector はアプリとタスクの CPU・メモリを分け合う。** Fargate はタスク単位で割り当てるため
- **どれだけ増えるかは測っていない。** PR 3 で、ローカルで SDK を起動したときとしないときに同じ負荷を掛け、レイテンシ（p50・p99）と CPU を比べる。大きく増えたら、ノイズの多い計装を絞る（「例外にしてよい条件」）か、相談する

### サービスが増えたときに変えるところ

| 増えるもの | 変えるところ |
|---|---|
| API・service・DB や Redis のクエリ・外部 API の呼び出し | なし。自動計装が拾う |
| 行動イベント | なし。行動イベントは OTel に載せず、回数は ClickHouse で集計する |
| Queue とジョブ | `@repo/queue` で作れば、トレースとジョブのメトリクスは自動。キューの滞留だけ、worker の `src/index.ts` の一覧にキュー名を足す |
| 新しいライブラリ（別の DB・メッセージングなど） | `@repo/otel` の計装の一覧に、そのライブラリの計装を足す（1 か所） |
| 新しい Node の app | `src/instrumentation.ts`・`env.ts` の 3 つの env・Dockerfile の `NODE_OPTIONS`・終わり方の `shutdownTelemetry`・Terraform の `otel_collector`。手順は `packages/otel/README.md` に書く |
| 送り先 | アプリは変えない（「送り先を決めたときにすること」） |

### api → worker のトレース（BullMQ）

`@repo/queue` の `BullMQJobQueue`（Queue）と `startBullMQWorker`（Worker）に、bullmq-otel の `BullMQOtel` を `telemetry` として渡す。

- `enableMetrics: true` にし、ジョブの完了数・失敗数・処理時間も記録する
- SDK が起動していなければ何もしないので、`telemetry` は常に渡す（起動しているかで分けない）
- processor が throw したら、`startBullMQWorker` が処理の span の状態を ERROR にする。BullMQ は失敗した span に例外を記録するだけで状態を変えず、ERROR でないと送り先でエラーとして数えられず、`tail_sampling` でも残らないため。リトライされる失敗も ERROR にする（PR #161 で確認を待っている）
- キューの滞留は、worker が queue ごとの `Queue` を持ち、30 秒ごとに `recordJobCountsMetric()` を呼んで記録する。SDK が起動しているときだけ動かす（起動していなければ Redis への問い合わせが無駄になるため）。worker の shutdown で止める
- worker のタスクが複数あると、同じキューの滞留を台数分記録する。値は同じなので、送り先で max か最後の値を見ればよい

```mermaid
sequenceDiagram
    participant client as クライアント
    participant api as api
    participant redis as Redis（BullMQ）
    participant worker as worker
    participant ch as ClickHouse
    client->>api: リクエスト
    Note over api: HTTP・Express の span（トレースの始まり）
    api->>redis: Queue.add（ジョブに trace の情報を入れる）
    api-->>client: レスポンス
    redis->>worker: ジョブを渡す
    Note over worker: ジョブの trace の情報を親にして span を作る
    worker->>ch: INSERT（HTTP の span）
```

### 業務の数

業務の数（ログイン数・メモの作成数など）は、OTel のメトリクスにしない。ClickHouse の行動イベントを集計して見る（D2 の回答 d）。

- 同じ回数は ClickHouse の `events` テーブルから出せ、アラートも作らないので、メトリクスにする利点が無い
- ログインは今、行動イベントに無い。`user_logged_in` を `EVENT_NAMES` に足し、一般ユーザーの Google ログインが成功したときに送出する（D3）
- `user_logged_in` は `CLIENT_REPORTABLE_EVENT_NAMES` に足さない。`POST /api/events` からログインを偽って送れないようにするため

### ローカル（ClickStack）

`docker-compose.yaml` に ClickStack のローカル用のイメージ（`docker.clickhouse.com/clickhouse/clickstack-local`、版を固定）を足す（D5）。

| ポート（ホスト:コンテナ） | 用途 |
|---|---|
| `${CLICKSTACK_UI_PORT:-8090}:8080` | UI。api の 8080 とぶつかるので、ホスト側を 8090 にする（D4） |
| `${OTEL_HTTP_PORT:-4318}:4318` | OTLP（HTTP）。アプリはここに送る |
| `${OTEL_GRPC_PORT:-4317}:4317` | OTLP（gRPC）。アプリは使わないが、ほかのツールから送れるように開ける |

api・worker・cron の `.env.local` に `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`・`OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=local`・`OTEL_LOG_LEVEL=warn` を足す（dotenvx で暗号化して置く）。ClickStack を止めているときは送るのに失敗するが、OTel の exporter は失敗をアプリに伝えない（要件 7）。

行動イベントの ClickHouse（`clickhouse` のサービス）とは別のコンテナにする。運用のデータを行動イベントの ClickHouse に入れない（user-behavior-events の設計）。

### AWS（ECS の Collector のサイドカー）

`infra/terraform/aws/modules/ecs-workload` に、Collector のサイドカーを足せる変数 `otel_collector` を足す。

サイドカーにするのは、次の理由による。

- アプリの送り先が、ローカルと同じ `localhost:4318` で済む。アプリの設定が環境で変わらない
- 送り先の URL・API キーを Collector だけが持ち、アプリは知らない。送り先を替えても、アプリの env もコードも変えない（要件 2）
- `localhost` への送信はすぐ終わるので、終了時の送り切り（上限 5 秒）に収まる。送り先への再送と溜め込みは Collector が受け持つ
- タスクと一緒に増え、一緒に止まる。常に動かす別のサービスを持たない（固定費を増やさない）

代償は、タスクごとに Collector のメモリ（上限 100 MiB）を使うことと、cron のような短いタスクでも毎回 Collector を起動すること。

| 採らなかった案 | 理由 |
|---|---|
| アプリから送り先に直接送る | 送り先の URL・API キーを全アプリの env に持たせることになり、替えるたびに全アプリの設定を直す。終了時の送り切りがインターネット越しになり、5 秒に収まらないことがある |
| Collector を 1 つの ECS サービス（gateway）として立てる | 常に動かすサービスが 1 つ増え（固定費と運用）、アプリからそこへの経路（Service Connect など）も要る。タスクをまたいだトレースを 1 か所で間引きたくなったら、サイドカーの後ろに足す（「やらないこと」） |

| 項目 | 中身 |
|---|---|
| 変数 | `otel_collector = { enabled, environment_name, traces_sampling_percentage }`。`enabled = false`（既定）なら今と同じ task definition になる。`traces_sampling_percentage` の既定は `100` |
| コンテナの並び | アプリが `containerDefinitions[0]`、Collector が `[1]`（R2 の回答）。cron の deploy が `[0]` の image を書き換えているため |
| イメージ | GHCR の contrib（`ghcr.io/open-telemetry/opentelemetry-collector-releases/opentelemetry-collector-contrib`、版を固定）。Docker Hub の取得回数の制限を避けるため GHCR にする。contrib にしたのは、ClickHouse・Datadog など、送り先ごとの exporter がそろっているため |
| 設定 | module に置く YAML のテンプレートを `templatefile` で埋め、環境変数 `OTEL_COLLECTOR_CONFIG` で渡し、`command = ["--config=env:OTEL_COLLECTOR_CONFIG"]` で読ませる。イメージを自前で作らずに済む |
| 設定の中身 | receiver は OTLP の HTTP（`localhost:4318` だけで待つ）。processor は、traces が `memory_limiter`（上限 100 MiB）→ `tail_sampling`（「トレースの間引き」）→ `transform`（`url.full` のクエリ文字列を消す）→ `redaction`、logs・metrics が `memory_limiter` → `redaction`（「送り先に個人情報を出さない」）。間引いてから伏せるのは、検査する span を減らすため。exporter はテンプレートの既定では `debug`（`verbosity: basic`。件数だけを Collector のログに出す）。送り先を決めたら書き換え、その exporter の `sending_queue` で束ねる（「まとめて送る設定」） |
| 止まったとき | Collector は `essential = false`。止まってもアプリのコンテナは動き続け、送るのに失敗するだけ（要件 7）。アプリは `dependsOn` で Collector の `START` を待つ（contrib のイメージにはシェルが無く、ヘルスチェックのコマンドが書けないため `HEALTHY` にしない） |
| ログ | Collector のログは同じ log group に、stream の接頭辞 `otel-collector` で出す |
| アプリに足す env | `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`、`OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=<環境>`、`OTEL_LOG_LEVEL=warn`（`enabled = true` のときだけ）。`OTEL_TRACES_SAMPLER` は渡さず、SDK は間引かない（既定の `parentbased_always_on`） |
| 環境ごとの値 | dev・prd・min とも `enabled = false`（D6 の回答 c）。`traces_sampling_percentage` は dev `100`、prd `10`（D7 の回答 b の 10% を、D11 で Collector に移した）、min は既定 |

Fargate のタスクのメモリは今のまま（api は変数、worker・cron は 512 MB）にする。Collector は `memory_limiter` で 100 MiB に抑え、`tail_sampling` がメモリに持つトレースの数もその中に収める（「トレースの間引き」）。有効にしたときに足りなければ、Container Insights で見て上げる（「例外にしてよい条件」）。

どの環境でも有効にしないので、今回は `enabled = true` のときの task definition を `terraform plan`（dev で変数を一時的に上書き）で確かめるところまでにする。実際に動くことは、送り先を決めて有効にするときに確かめる。

### 送り先を決めたときにすること

アプリのコードは変えない。変えるのは Collector の設定と env だけ（要件 2）。

1. Collector の設定のテンプレートの `exporters` に、送り先の exporter を書く。OTLP を受ける送り先は `otlphttp`（URL と認証のヘッダ）、独自の受け口の送り先は contrib の専用の exporter（`datadog`・`clickhouse` など）を使う。`sending_queue` の `batch` と `retry_on_failure` を、送り先の上限と課金に合わせて決める
2. 送り先の API キーを Secrets Manager に置き、Collector のコンテナに secret として渡す。設定の中では `${env:<変数名>}` で読む
3. `service.pipelines` の traces・metrics・logs の exporters を `debug` から送り先に替える
4. 送る環境の `otel_collector.enabled` を `true` にし、`traces_sampling_percentage` を送り先の課金に合わせて見直す。`terraform apply` の後、cron の次の実行より前に deploy を流す。Terraform が作る cron の task definition は `:latest` のイメージを指し（deploy は `:latest` を push しない）、Scheduler は family の最新の revision で起動するため、deploy までの間に cron が正しいイメージで動かない（1-research.md の Terraform が task definition を変えたとき）。api・worker は、次の deploy から Collector つきで動く
5. CloudWatch Logs への stdout を残すかを決める（「やらないこと」）
6. NAT Gateway を通る量を見積もる。NAT Gateway の課金は送る道具（OTel・dd-trace など）に依らず、通った量で決まる。今は VPC endpoint が無く、CloudWatch Logs へのログも NAT Gateway を通っている。量が多ければ、送り先が PrivateLink（VPC の interface endpoint）に対応しているかを確かめ、NAT Gateway を通さずに送るかを決める

### min（Lambda）

何も足さない。min の Lambda の env には `OTEL_EXPORTER_OTLP_ENDPOINT` を入れないので、`instrumentation.js` は読み込まれても SDK を起動しない（要件 10）。min の worker・cron（ECS）も `otel_collector.enabled = false` のままにする。

### 依存を上げる

| もの | 今 | 上げた後 | 理由 |
|---|---|---|---|
| Node（Docker の api・worker・cron と `packages/db/Dockerfile.migration`、CI の lint・test） | 20 | 26（D1） | 最新の OTel が `>=22.15.0` を求める。Node 20 は 2026-04-30 にサポートが終わっている |
| ルートの `package.json` の `engines.node` | `>=18.0.0` | `>=22.15.0` | OTel が動く最低の版にする。Vercel は `engines` で Node の版を選ぶので、具体的な版にしない |
| BullMQ | 5.78.0 | 6 の最新 | bullmq-otel の 2.x が `bullmq >=6` を求める。v6 で消えた繰り返しジョブの API はこのリポジトリで使っていない |

### 設定（env）

| 変数 | 読む app | 既定 | ローカル | dev・prd（ECS） | min |
|---|---|---|---|---|---|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | api・worker・cron | なし（SDK を起動しない） | `http://localhost:4318` | Collector を有効にしたときだけ `http://localhost:4318`（module が足す） | なし |
| `OTEL_SDK_DISABLED` | 同上 | `false` | なし | なし | なし |
| `OTEL_LOG_LEVEL` | SDK | なし（SDK の warn・error をどこにも出さない） | `warn`（D10 の回答 a） | Collector を有効にしたときだけ `warn`（D10 の回答 a） | なし |
| `TELEMETRY_LOG_LEVEL` | api・worker・cron（`@repo/otel` に渡す） | `warn` | なし（`warn`） | なし（`warn`） | なし |
| `OTEL_RESOURCE_ATTRIBUTES` | SDK | なし | `deployment.environment.name=local` | Collector を有効にしたときだけ `deployment.environment.name=<環境>` | なし |
| `OTEL_TRACES_SAMPLER`・`OTEL_TRACES_SAMPLER_ARG` | SDK | `parentbased_always_on`（SDK の既定） | なし（全件） | なし（全件を Collector に送り、Collector で間引く。D11） | なし |
| `SERVICE_VERSION` | api・worker・cron（`@repo/otel` に渡す） | なし（`service.version` を付けない） | なし | deploy がイメージに入れる（イメージのタグ） | worker・cron は同じ。api（Lambda）は SDK を起動しない |

secret は足さない。送り先の API キーは、送り先が決まったときに Secrets Manager に置き、Collector の設定から `${env:...}` で読む。

### 観点

| 観点 | 設計 |
|---|---|
| 画面 | 対象外（アプリの画面は変えない。ClickStack の UI は外部のツール） |
| API | 対象外（パス・入出力は変えない）。api は受けたリクエストの `traceparent` ヘッダを親にして span を作るようになる |
| テーブル | 対象外（DB・ClickHouse の行動イベントのテーブルは変えない） |
| 処理の流れ | 「api → worker のトレース」の図。ジョブの処理の中身は変えない |
| 自動リトライ | OTLP の exporter が送り直す（SDK の既定）。BullMQ のジョブのリトライは今のまま。リトライのたびに、同じトレースの下に処理の span が増える |
| 冪等性 | 対象外（送る観測のデータは重複・欠落してもよい。行動イベントの重複排除は今のまま） |
| 同時実行 | キューの滞留は worker のタスクの台数分記録される（値は同じ） |
| 権限 | Collector は `localhost` だけで待ち、外から受けない。api は外部から来た `traceparent` も受け入れるが、残すかは Collector の `tail_sampling` が決めるので、クライアントは残すことを強制できない（`sampled` を外した `traceparent` で記録させないことはできる）。`pg` のパラメータの値・Redis のコマンドの引数・HTTP のヘッダは記録しない。ログと Collector で個人情報と秘密を伏せる（「送り先に個人情報を出さない」） |
| 失敗したとき | 送り先・Collector に送れなくても、リクエスト・ジョブ・タスクは失敗しない（OTel の exporter は失敗を呼び出し元に伝えない）。送れなかった分は再送した後に捨てる（「アプリ → Collector の送り方」「Collector → 送り先の送り方」）。終了時の送り切りは 5 秒で打ち切り、ECS の停止の猶予を超えない |
| 既存データの移行 | BullMQ 6: Redis に古い繰り返しジョブは無い（使っていない）ので移行しない。待っているジョブはそのまま v6 の worker が処理する |
| ログと監視 | このタスクそのもの。stdout のログは今のまま CloudWatch Logs に出す |
| リリースと戻し方 | 依存の更新（Node・BullMQ）は単独の PR にし、問題があればその PR を戻す。計装は env で切り替わる（`OTEL_EXPORTER_OTLP_ENDPOINT` を消すか `OTEL_SDK_DISABLED=true` で止まる）。Collector は `otel_collector.enabled = false` で外れる |
| テスト | `@repo/otel` は起動の条件と、起動していないときの `shutdownTelemetry`、warn より下のログを捨てて warn・error を渡すことを確かめる。`@repo/queue` は実際の Redis で、積んだときの trace が処理の span の親になることを確かめる。api は、Google ログインの成功で `user_logged_in` を送出し、失敗したときは送出しないことを確かめる。全体はローカルの ClickStack で、api → worker が 1 本のトレースになることを手で確かめる。Collector は `terraform plan` で task definition を確かめ、設定のテンプレートを同じ版の Collector で手元で動かして、エラーのトレースが残ること・ヘルスチェックが捨てられること・email などが伏せられることを確かめる。`@repo/logger` は、伏せる値と伏せない値（ID・時刻の数字、Luhn に通らない 16 桁）をテストで確かめる。`@repo/otel` は `serviceVersion` があるときだけ resource に付くことを確かめる |

### 例外にしてよい条件

- Collector の `memory_limiter` の上限と Fargate のタスクのメモリは、dev で動かして足りなければ上げてよい
- 計装の一覧は、実装で動かしてみて、ノイズが多い span を出すもの（Express の middleware ごとの span など）の設定を絞ってよい。計装そのものを外すときは聞く
- tsx の版の都合で、`instrumentation.ts` の読み込み方が上の表どおりに動かないときは、本体より先に 1 回だけ読み込まれる別の方法に替えてよい（替えた方法と確かめた結果を PR に書く）

### やらないこと

| やらないこと | 理由 | 着手するきっかけ |
|---|---|---|
| 送り先（ClickStack・Datadog・New Relic など）の exporter の設定と API キー | 送り先が決まっていない（R1） | 送り先を決めたとき |
| アラート・ダッシュボード | 送り先の機能のため（R5 の補足に回答が無かったので、R1 が a であることから作らない前提にした） | 送り先を決めたとき |
| CloudWatch Logs への stdout をやめる | 送り先が決まるまで、AWS でログが残るのは CloudWatch Logs だけ | 送り先を決めたとき（二重の費用になるため） |
| min（Lambda）の api の計装 | Cloudflare に移すかが決まっていない（R3） | Lambda に残すか、Cloudflare に移すかを決めたとき |
| web・admin（Next.js）の計装 | デプロイ先（Vercel・Cloudflare など）が決まっていない（2026-12-29 の回答）。Workers に移るなら、Node の SDK ではなく Workers の機能で出すことになる | web・admin のデプロイ先を決めたとき。調べた内容（`@vercel/otel` の `propagateContextUrls` など）は 1-research.md にある |
| ECS の Collector を有効にする | 送り先が無い（D6 の回答 c） | 送り先を決めたとき |
| タスクをまたいだトレースを 1 か所で間引く（Collector の gateway と `loadbalancing` exporter） | 常に動かすサービスが増える。サイドカーの `tail_sampling` でも、エラーでないトレースは `hash_salt` でそろう | worker 側だけのエラーで、api 側の span が無いトレースが調べるのに困るほど多くなったとき |
| `logger.error` を出したトレースを必ず残す（span を `ERROR` にする） | `@repo/logger` が `@opentelemetry/api` に依存することになる。5xx・ライブラリの失敗は計装が `ERROR` にする | 例外を受け止めて正常に返すところのトレースが、調べるのに要るとき |
| エラーのまとめ（fingerprint）・source map での stack の解決・Jira への起票 | 送り先が決まっていない。送り先（ClickStack・Datadog など）の機能でまとめられる | 送り先を決めて、エラーのまとめ方が足りなかったとき |
| ブラウザ・mobile の計装（RUM） | OTel のブラウザ・React Native の対応が server ほど揃っていない | フロントの遅さ・エラーを追いたくなったとき |
| console・silent のロガーへの `trace_id` | console はローカル用、silent はテスト用 | なし |
| Collector のキューをディスク（EFS）に置く | Fargate のディスクはタスクと一緒に消える。EFS を足すと費用と構成が増える | 送り先の障害で失うデータが問題になったとき |
| Collector 自身のメトリクス（送信の失敗数・キューの長さ）を送る | 送り先が無い | 送り先を決めたとき（Collector の `service.telemetry` で送り先に送る） |
| Terraform のテスト（Collector を無効にしたとき、ECS のタスク定義が今と変わらないこと）を足し、CI で流す | 今は要らない（2026-12-30 の回答）。手元の `terraform test` では確かめた | 必要になったとき |
| ECS の resource detector がメタデータに送る GET を、外への HTTP の時間のメトリクスと span から外す | SDK の起動ごとに 2 回だけで小さいので、許容する（2026-12-30 の回答）。外すには detector を NodeSDK の `start()` の中で動かす必要があり、resource を `createResource` の 1 か所で組み立てる今の作りが変わる | なし |

<details><summary>真似る既存の実装（6 件）</summary>

| # | 場所 | 何を真似るか |
|---|---|---|
| C1 | `packages/logger/src/logger-factory.ts:14` | 1 回だけ作って使い回す（`startTelemetry` の 2 回目以降は何もしない） |
| C2 | `apps/api/src/middleware/flush-events.ts:16` | 待つ時間に上限を置き、超えたら warn を残して返る（`shutdownTelemetry` の 5 秒） |
| C3 | `packages/events/src/queue-tracker.ts:9` | `EventTracker` の実装の形（`MeteredEventTracker`。D2 が d になり、使わなくなった） |
| C4 | `apps/api/src/index.ts:116` | tracker を env で選んで組み立てる場所（ここで作った tracker を `AuthGoogleController` にも渡す） |
| C5 | `infra/terraform/aws/modules/ecs-workload/main.tf:31` | `merge` で条件つきの項目を足すコンテナ定義の書き方 |
| C6 | `docker-compose.yaml` の `postgres` の `ports` | `${POSTGRES_PORT:-5433}:5432` のように、ホスト側のポートを env で変えられる書き方 |

</details>

## PR の分け方

| PR | 作るもの | 前提の PR |
|---|---|---|
| 1 | chore: Node を 26 に上げる（Dockerfile の api・worker・cron・migration、CI、ルートの `engines`） | なし |
| 2 | queue: BullMQ を 6 に上げる | なし |
| 3 | otel: `@repo/otel` を作り、api・worker・cron で起動・終了する（トレース・ログの相関と送出・HTTP とランタイムのメトリクス）。ローカルの ClickStack と `.env.local`。`packages/otel/README.md`・`docs/tech-stack/opentelemetry.md`・ルートの CLAUDE.md のアーキテクチャ戦略 | 1 |
| 4 | queue・worker: bullmq-otel（api → worker のトレース、ジョブのメトリクス、キューの滞留） | 2, 3 |
| 5 | api: `user_logged_in` の送出（業務の数は ClickHouse で集計する。D2 の回答 d） | なし |
| 6 | infra: ECS の Collector のサイドカー（module と、dev・prd・min の変数。どれも無効）。Collector の `tail_sampling`・`redaction`・`transform` と、SDK で間引くのをやめる（D11・D14） | 3 |
| 7 | otel・deploy: `service.version`（deploy の build arg、Dockerfile、`env.ts`、`@repo/otel`）（D11・D14） | 3 |
| 8 | logger: 値で伏せる redact（email・JWT・Bearer トークン・カード番号）（D11・D12・D14） | なし |

## 質問

### D1 — Node をどの版に上げるか

最新の OTel は `node >=22.15.0` が必要。今の Docker と CI は Node 20（2026-04-30 にサポート終了）。web・admin を動かす Vercel の Node は `engines` で選ばれるので、ここで決める版とは別に決まる。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 26 **（推奨）** | 2026-10-28 から Active LTS で、2029-04-30 までサポートされる。OTel の README が対応を明記している | Active LTS になって 2 か月で、周りのツール（Expo・Vercel のビルドなど）が 26 で試されている数は 24 より少ない |
| b | 24 | 1 年以上使われていて、周りのツールの対応が確実 | 2026-10-20 から Maintenance で、2028-04-30 に終わる。1 年早く次の更新が要る |

> **推奨は a。** 「版はすべて上げてよい」という回答に沿い、次に上げるまでの期間が長い方を選ぶ。

**回答**: a（2026-12-29）

### D2 — 業務の数（R5 の c）をどう数えるか

業務の数は、今の行動イベント（`memo_created` など）と同じものを数えれば足りる。行動イベントは service が成功したときだけ、ログイン中のユーザーについてだけ送出している。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `EventTracker` を包み、送出したイベントを名前ごとに数える **（推奨）** | service を変えない。数える名前の正本が `EVENT_NAMES` 1 か所になり、行動イベントと数がずれない | 行動イベントにしていない数（匿名ユーザーの操作など）は数えられない。数えたいものは行動イベントとして足すことになる |
| b | service が `deps` で受け取る、数えるための interface を作る | 行動イベントと関係なく、何でも数えられる | service の呼び出しが 2 つ（イベントと数）に増え、名前の一覧も 2 つになる |
| c | コードを書かず、HTTP のメトリクス（ルートとステータス）から送り先で数える | 実装が要らない | ルートが HTTP のメトリクスに入るかが未確認（1-research.md の未確認のこと）。業務の言葉で数えられず、API を変えると数え方も変わる |
| d | 今回は取らない。回数は ClickHouse の行動イベントを集計して見る | コードが要らない。回数の元のデータは、すでに ClickHouse にある | 監視ツールのダッシュボード・アラートで、エラー率などと並べて見られない。見るたびに ClickHouse に問い合わせる |

> **推奨は a。** 要件 8（行動イベントと別系統）を保ちつつ、数え方の正本を増やさないため。

2026-12-29 に「業務の数とは何？」と質問があったので補足し、選択肢 d を足した。

- 業務の数は、R5 の c「業務の数（ログイン数・メモの作成数など）」のこと。1 分ごとのメモの作成数・ログイン数のような、業務の操作の回数を、メトリクス（時刻ごとの数）として監視ツールに出す
- 同じ回数は、ClickHouse の行動イベント（1 件ずつの記録）を集計しても出せる。違いは使い道で、行動イベントは「誰が・いつ・何をしたか」を後から分析するためのもの、メトリクスは監視ツールでエラー率・レイテンシと並べて見て、アラートを掛けるためのもの（例: デプロイの直後からメモの作成数が 0 になったことに気づく）

**回答**: a（2026-12-29。「イメージがついていないので一旦推奨案で」）

2026-12-29 に d へ変えた。a で作った PR 5 を見て「行動イベントの数のメトリクスなんていらないよね？」と質問があり、同じ回数は ClickHouse を集計すれば出せ、アラートも作らないので、a をやめた。ログインの行動イベント（D3）は残す（「user_logged_inだけ残す方針に変更して」）

### D3 — ログインを行動イベント（`user_logged_in`）として足すか

R5 の c の例の「ログイン数」は、今は行動イベントに無い。D2 が a なら、行動イベントに足さないと数えられない。admin のログインは、`TrackEventInput` の `userId` が一般ユーザーの ID なので、行動イベントにできない。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `user_logged_in` を足し、一般ユーザーの Google ログインの成功で送出する（dev-login は送出しない） **（推奨）** | ログイン数が業務の数として取れ、ClickHouse でも分析できる | 行動イベントの種類が 1 つ増える（`EVENT_NAMES` と送出のコード） |
| b | 足さない（ログイン数は今回は取らない） | 変更が少ない | R5 の c の例のログイン数が取れない |

> **推奨は a。** R5 の回答（c まで）に沿うため。dev-login は開発用なので数に入れない。

**回答**: a（2026-12-29。「タス」を「足す」と読んだ）

D2 が d になった後も a のまま（2026-12-29）。ログイン数は ClickHouse の `events` テーブルで集計する

### D4 — ローカルの ClickStack の UI と api の 8080 番のぶつかりを、どちらで避けるか

api の 8080 は、ローカルのほかに Lambda Web Adapter（`AWS_LWA_PORT`）・ECS の `container_port`・ALB のターゲット・web と admin の `API_URL` の既定値・ドキュメントに書いてある。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | ClickStack の UI をホストの 8090 で公開する（`${CLICKSTACK_UI_PORT:-8090}:8080`） **（推奨）** | `docker-compose.yaml` の 1 行で済み、api のポートに関わる設定を変えない | ClickStack のドキュメントの `localhost:8080` と違う URL で開くことになる |
| b | api を 8000 に変える | ClickStack のドキュメントどおりの URL で開ける | api のポートは AWS の設定・deploy・web と admin の env にも出てくるので、変える場所が多い。ローカルだけ変えると、環境で番号が違う |

> **推奨は a。** 変える場所が 1 か所で済むため。

**回答**: a（2026-12-29）

### D5 — ローカルで ClickStack を常に起動するか

ClickStack のローカル用のイメージは、1 GB の RAM と 1 コアを推奨している。今の `docker-compose.yaml` には Postgres・Redis・ClickHouse がある。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | `docker compose up` で常に起動し、`.env.local` でも常に送る **（推奨）** | 何もしなくても見られる。手順が増えない | Docker のメモリを 1 GB ほど多く使う |
| b | compose の profile で、使うときだけ起動する（`.env.local` には送り先を書かず、使うときに足す） | 使わない人はメモリを使わない | 見るたびに起動と env の追加が要る |

> **推奨は a。** ローカルの設定は手順を増やさない方を優先する（今の `docker-compose.yaml` もすべてのサービスを常に起動している）。

**回答**: a（2026-12-29）

### D6 — ECS の Collector を、どの環境で有効にするか

送り先が無いので、有効にしても `debug` exporter が件数を CloudWatch Logs に出すだけになる。有効にすると、アプリの SDK も動き始める（CPU・メモリを少し使う）。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | dev だけ有効、prd・min は無効 **（推奨）** | dev で、サイドカー・deploy・送り出しまで通ることを確かめられる。prd は送り先が無いのに SDK を動かさずに済む | prd で初めて有効にするとき、prd の Blue/Green の deploy とサイドカーの組み合わせを、そのときに確かめる必要がある |
| b | dev・prd とも有効 | prd の deploy との組み合わせも今確かめられる | 送り先が無いのに、prd でサイドカーと SDK を動かし続ける |
| c | どちらも無効（module で作れるようにだけしておく） | 今の AWS の環境は何も変わらない | サイドカーが動くことを、どの環境でも確かめないまま残る |

> **推奨は a。** R2 の回答（今回入れる）に沿って dev で動くことを確かめ、prd は要件 13（送り先が決まるまで外へ送らない）に合わせて、送り先と一緒に有効にする。

**回答**: c（2026-12-29）

### D7 — トレースのサンプリングの既定をどうするか

サンプリングは送り先の費用に効く。今は送り先が無いので、費用はかからない。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | ローカル・dev は全件。prd の率は、送り先を決めるときに決める（module の変数の既定を `1.0` にしておく） **（推奨）** | 今は全件を見て、送り方を確かめられる。率を費用の分かる送り先と一緒に決められる | prd を有効にするときに、率を決め忘れると全件を送る |
| b | 今から prd の既定を 10%（`parentbased_traceidratio`・`0.1`）にする | 決め忘れても、費用が膨らみにくい | 送り先の課金の仕方を知らないまま決める数字になる |

> **推奨は a。** prd は D6 で無効にするので、率は送り先と一緒に決めればよい。「やらないこと」の送り先の設定のときに、率も決める。

D11 で、間引く場所を SDK から Collector（`tail_sampling`）に移した。prd の 10% はそのまま。

**回答**: b（2026-12-29）

### D8 — PR の分け方はこれでよいか

「PR の分け方」の 7 つ（回答の後、web・admin を外して 6 つにした）。依存の更新（PR 1・2）は、問題が起きたときに戻しやすいよう計装と分けた。PR 4〜6 は PR 3 の後なら、どの順でもよい。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 表のとおり 7 つ **（推奨）** | 1 つの PR が 1 つの関心ごとで、レビューと戻しが楽 | PR の数が多い |
| b | PR 1・2（依存の更新）を 1 つにまとめる | PR が 1 つ減る | Node と BullMQ のどちらで壊れたかを分けにくい |

> **推奨は a。**

**回答**: a（2026-12-29）。web・admin を外したので、PR は 6 つになった

### D9 — warn・error だけを OTLP に送るために、どこでログを絞るか

要件 14 のため。pino の計装には OTel に送るレベルを絞る設定が無く、winston の計装にはある（1-research.md のログの送るレベルの絞り方）。どちらの案でも、info・debug のログは今のまま stdout（CloudWatch Logs）に出る。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | アプリの SDK で絞る。`@repo/otel` が、`TELEMETRY_LOG_LEVEL`（既定 `warn`）より下のログを OTLP に送る前に捨てる **（推奨）** | ローカルと AWS で同じ挙動になる（ローカルの ClickStack にも warn・error だけが入る）。pino・winston のどちらでも効く。Collector に info を送らないので、Collector の CPU・メモリを使わない | しきい値を変えるには env を変えてアプリを再デプロイする（コードは変えない） |
| b | Collector で絞る（contrib の `filter` processor で severity が warn より下のものを捨てる） | Collector の設定だけで変えられる。送り先ごとに変えられる（例: ClickStack には warn 以上、別の送り先には全部） | ローカルはアプリから ClickStack に直接送るので絞られず、info も ClickStack に入る。アプリは全部のログを Collector に送る |

> **推奨は a。** ローカルと AWS で ClickStack に入るログが同じになり、送る量も入口で減らせるため。送り先ごとに分けたくなったら、b を足せる。

**回答**: a（2026-12-29。「基本はaで良さそう」）

### D10 — アプリの SDK が送信に失敗したことを、どこに出すか

`NodeSDK` は、`OTEL_LOG_LEVEL` が無いと SDK の warn・error をどこにも出さない（1-research.md の OTel JS の診断のログ）。Collector が落ちていても、アプリのログには何も出ない。Collector は `essential = false` なので、落ちたままタスクが動き続けうる。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | ECS（Collector を有効にしたとき）とローカルで `OTEL_LOG_LEVEL=warn` を渡し、SDK の warn・error を stdout・stderr（CloudWatch Logs）に出す **（推奨）** | Collector が落ちたことに、アプリのログで気づける。コードは要らない | Collector が落ちている間は、送るたびに（ログは 1 秒ごと）エラーが出続け、CloudWatch Logs の量が増える。SDK が出す形は JSON ではない |
| b | 出さない（`NodeSDK` の既定） | ログが増えない | Collector が落ちても気づけず、送り先にデータが来ないことで気づくしかない |
| c | `@repo/otel` が SDK の warn・error を `@repo/logger` に流す | ほかのログと同じ JSON の形になる | `@repo/logger` の warn・error は OTLP にも送るので、「送れなかった」というログを送ろうとしてまた失敗する、という繰り返しを避ける作りが要る |

> **推奨は a。** 送れていないことに気づけない（b）より、ログが増える方がよい。Collector が落ちるのはまれで、落ちたらタスクを入れ替えれば止まる。

**回答**: a（2026-12-29）

### D11 — PR 3 の後に見つけた、足すと良さそうな作りを取り入れるか

PR 3 の後に、ほかの OTel の作りと比べて、足すと良さそうなものを挙げた。どれも送り先に依らないもの。

| # | 取り入れる候補 | メリット | デメリット |
|---|---|---|---|
| 1 | エラーを含むトレースを必ず残す（SDK で間引くのをやめ、Collector の `tail_sampling` で間引く） | prd で 10% に間引いても、エラーのトレースが消えない | アプリが全部のトレースを作って送るので CPU を多く使う。Collector が 30 秒分のトレースをメモリに持つ。タスクをまたぐトレースは片方だけ残ることがある |
| 2 | Collector の `redaction`・`transform` で、送り先に出す値をもう一度伏せる | 計装が作る span の値（エラーの message・URL）も伏せられる | Collector の正規表現ではカード番号の Luhn の検査ができず、数字の ID を伏せることがある |
| 3 | resource に `service.version`（イメージのタグ）を付ける | どの版で起きたかを見分けられる | deploy の workflow と Dockerfile を変える |
| 4 | Collector で束ねてから送り先に送る | 送り先への送信の回数が減る | なし（もとの設計の `sending_queue.batch` で足りる） |
| 5 | `@repo/logger` で、値（email・JWT など）でも伏せる | stdout と OTLP の両方、ローカルにも効く | ログのたびに文字列を正規表現で検査する |

> **推奨はすべて取り入れる。** どれも送り先に依らず、送り先を決めたときにも作り直さずに済むため。4 は、`batch` processor ではなく、もとの設計どおり送り先の exporter の `sending_queue.batch` で束ねる。回答の後に、`batch` processor が非推奨で、既定の配布物から外れる予定と分かったため（contrib 0.167.0 にはまだあり、使うと警告が出る。PR 6 で確かめた）。

**回答**: すべて取り入れる（2026-12-29）

### D12 — ログと Collector で、どの値を伏せるか

キーの名前で伏せる仕組み（`REDACT_KEYS`）は今もある。ここで決めるのは、値の形で伏せるもの。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | email・JWT・Bearer トークン・カード番号（ログでは Luhn の検査に通るものだけ） **（推奨）** | 誤って伏せることが少ない | 電話番号・住所などは伏せない |
| b | a に、電話番号・10 桁以上の数字も足す | 伏せる範囲が広い | ID や時刻（ミリ秒の epoch は 13 桁）まで伏せ、ログで調べにくくなる |

> **推奨は a。** 観測のデータで ID と時刻が読めないと、調べられなくなるため。

**回答**: a（2026-12-29。「全て推奨案でOK」）

### D13 — ヘルスチェックのトレースを、Collector で捨てるか

ALB は `/api/health` を定期的に呼ぶ。`/api/health/ready` は DB・Redis の span も作る。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 捨てる（`tail_sampling` の `drop` で、トレースごと） **（推奨）** | 送り先の件数と費用が減り、トレースの一覧が見やすくなる | ヘルスチェックが遅いときに、トレースで調べられない（メトリクスと ALB のログには残る） |
| b | 捨てない | ヘルスチェックの遅さもトレースで調べられる | 件数の多くがヘルスチェックになる |

> **推奨は a。**

**回答**: a（2026-12-29。「全て推奨案でOK」）

### D14 — D11 の取り入れるものを、どの PR に入れるか

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 1・2・4 を PR 6（Collector）、3 を新しい PR 7、5 を新しい PR 8 にする **（推奨）** | Collector の設定は Collector の PR にまとまる。PR 7・8 は小さく、PR 4・5 と独立に進められる | PR が 2 つ増える |
| b | 3 と 5 も PR 6 に入れる | PR の数が増えない | Terraform・workflow・アプリのコードが 1 つの PR に混ざる |

> **推奨は a。**

**回答**: a（2026-12-29。「全て推奨案でOK」）
