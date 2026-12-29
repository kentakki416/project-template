# PR 6 — infra: ECS の Collector のサイドカー（どの環境も無効）

## 何をするか

`infra/terraform/aws/modules/ecs-workload` に、OTel Collector のサイドカーを足せる変数 `otel_collector` を足す。Collector はトレースを `tail_sampling` で間引き（エラーを含むものは残す）、送り先に出す値を `redaction`・`transform` で伏せる。アプリの SDK には間引かせない。dev・prd・min の api・worker・cron には変数を渡すが、どれも `enabled = false` のままにし、今の AWS の環境は変えない。PR 3 の、アプリが `OTEL_EXPORTER_OTLP_ENDPOINT` で SDK を起動する作りが前提。

## 対象

- [2-design.md](../2-design.md) の「AWS（ECS の Collector のサイドカー）」「アプリ → Collector の送り方」「Collector → 送り先の送り方」「トレースの間引き」「送り先に個人情報を出さない」（D6 の回答 c・D7 の回答 b・D11・D12・D13）
- module: `ecs-workload`。env: `dev`・`prd`・`min` の `ecs_api`・`ecs_worker`・`ecs_cron`（`ecs_migration`・`ecs_dwh_migration` には渡さない）

## 処理の流れ

1. `variables.tf` に `otel_collector` を足す。`object({ enabled = bool, environment_name = optional(string), traces_sampling_percentage = optional(number, 100) })`、既定は `{ enabled = false }`。`enabled` が true なら `environment_name` が必須、`traces_sampling_percentage` は 0 以上 100 以下、を validation で止める
2. 設定を書く前に、ローカルの ClickStack で次の属性の名前を確かめる（api を `pnpm dev` で起動し、UI のトレースを見る）
   1. HTTP の受けの span で path が入る属性（`url.path` か `http.target` か）。`/api/health` と `/api/health/ready` を呼んで見る
   2. 外への HTTP（undici・http）の span で URL が入る属性（`url.full` か `http.url` か）
3. module に Collector の設定のテンプレート `otel-collector.yaml.tftpl` を置く（コード例）
   1. receivers: `otlp` の `http` を `localhost:4318` だけで待つ
   2. processors:
      1. `memory_limiter`（`check_interval: 1s`、`limit_mib: 100`）
      2. `tail_sampling`。`decision_wait: 30s`、`decision_wait_after_root_received: 1s`、`num_traces` は既定（50000）より小さくする（値は動作確認で決める）。policy は、ヘルスチェックのトレースを捨てる `drop`（2 の 1 で確かめた属性が `/api/health` か `/api/health/` で始まる）、`status_code`（`ERROR`）、`probabilistic`（`hash_salt` は固定の文字列、`sampling_percentage` は変数）
      3. `transform`。外への HTTP の span の URL の属性（2 の 2）から、`?` より後ろを消す
      4. `redaction`。`allow_all_keys: true`、`blocked_key_patterns` は `password`・`token`・`secret`・`authorization`・`cookie` を含むキー（大文字小文字を区別しない）、`blocked_values` は email・JWT・Bearer トークン・カード番号（主なブランドの先頭の数字と桁数、前後が数字でないこと）、`summary: info`
   3. exporters: `debug`（`verbosity: basic`）。束ねない（`debug` は受けたものをその場で出す）。送り先の exporter に替えるときに `sending_queue.batch` を書くことを、テンプレートのコメントに書く。`batch` processor は使わない（非推奨で、既定の配布物から外れる予定。contrib 0.167.0 にはまだあり、使うと警告が出る）
   4. service.pipelines: traces は `memory_limiter` → `tail_sampling` → `transform` → `redaction` → `debug`。metrics・logs は `memory_limiter` → `redaction` → `debug`
4. `main.tf` の `container_definitions` を、アプリのコンテナと、`enabled` のときだけ Collector のコンテナを並べる形にする
   1. アプリは `containerDefinitions[0]` のまま。`enabled` のときだけ、`environment` に `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`・`OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=<environment_name>`・`OTEL_LOG_LEVEL=warn` を足し、`dependsOn = [{ containerName = "otel-collector", condition = "START" }]` を足す。`OTEL_TRACES_SAMPLER` は渡さない
   2. Collector は `name = "otel-collector"`、GHCR の contrib のイメージ（今の最新の版に固定。module の `locals` に置く）、`essential = false`、`command = ["--config=env:OTEL_COLLECTOR_CONFIG"]`、`environment` に `OTEL_COLLECTOR_CONFIG = templatefile(...)`（`traces_sampling_percentage` を渡す）、`logConfiguration` はアプリと同じ log group で `awslogs-stream-prefix = "otel-collector"`
   3. `enabled = false` のときは、今と同じ JSON になる（差分が出ない）こと
5. env の `dev`・`prd`・`min` の `main.tf` で、`ecs_api`・`ecs_worker`・`ecs_cron` に `otel_collector` を渡す。どれも `enabled = false`。`environment_name` は環境名、`traces_sampling_percentage` は dev `100`、prd `10`、min は渡さない（既定）
6. module の README（無ければ `variables.tf` の description）に、`otel_collector` の意味と、送り先を決めたときにすること（設定のテンプレートの exporters を書き換え、`sending_queue.batch` を書く・API キーを Collector のコンテナにだけ渡す・`enabled` を true にする・有効にするときの順番）を書く
7. `docs/tech-stack/opentelemetry.md` を直す
   1. AWS では Collector を ECS のサイドカーとして置くことと、その理由（アプリは同じタスクの `localhost:4318` に送るだけで済む。送り先の API キーを Collector のコンテナにだけ渡せる。送り先を替えるときは Collector の設定だけを変える）
   2. トレースは Collector で間引き、エラーを含むトレースは残すこと。SDK で間引かない理由（リクエストの始まりで決めると、エラーのトレースも同じ割合で捨てる）と、サイドカーは自分のタスクの span しか見ないこと
   3. 送り先に出す前に Collector でも値を伏せること（ログの伏せ方は PR 8 で `@repo/logger` に入る）
   4. 「何に使っているか」の図の Collector の箱を「ローカルは ClickStack の中、ECS はサイドカー」にする
   5. 有効にする手順は書かず、module の README（6）を指す
8. `packages/otel/README.md` の SDK の env の一覧の `OTEL_TRACES_SAMPLER` の行に、ECS では渡さず Collector で間引くことを書く
9. ルートの `CLAUDE.md` を直す
   1. 「インフラ」に、ECS では OTel の Collector をアプリのタスクのサイドカーとして置く（今はどの環境も無効）ことを 1 行足す
   2. 「観測（OpenTelemetry）」に、トレースは Collector で間引き、エラーを含むものは残す（SDK では間引かない）ことを 1 行足す
10. `terraform fmt`・`terraform validate`

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `infra/terraform/aws/modules/ecs-workload/variables.tf` | 変更 | `otel_collector` |
| `infra/terraform/aws/modules/ecs-workload/main.tf` | 変更 | コンテナの並び、env、`dependsOn` |
| `infra/terraform/aws/modules/ecs-workload/otel-collector.yaml.tftpl` | 新規 | Collector の設定（`tail_sampling`・`transform`・`redaction`） |
| `infra/terraform/aws/env/{dev,prd,min}/main.tf` | 変更 | `otel_collector` を渡す（無効） |
| `docs/tech-stack/opentelemetry.md` | 変更 | サイドカーに置くこと、Collector で間引くこと・伏せること、図の Collector の箱 |
| `packages/otel/README.md` | 変更 | `OTEL_TRACES_SAMPLER` を ECS では渡さないこと |
| `CLAUDE.md` | 変更 | 「インフラ」と「観測」に 1 行ずつ |

<details><summary>コード例</summary>

```hcl
locals {
  otel_collector_container = {
    name      = "otel-collector"
    image     = local.otel_collector_image
    essential = false
    command   = ["--config=env:OTEL_COLLECTOR_CONFIG"]
    environment = [{
      name = "OTEL_COLLECTOR_CONFIG"
      value = templatefile("${path.module}/otel-collector.yaml.tftpl", {
        traces_sampling_percentage = var.otel_collector.traces_sampling_percentage
      })
    }]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.this.name
        awslogs-region        = data.aws_region.current.id
        awslogs-stream-prefix = "otel-collector"
      }
    }
  }
}

container_definitions = jsonencode(concat(
  [local.app_container],
  var.otel_collector.enabled ? [local.otel_collector_container] : [],
))
```

アプリのコンテナの `environment` は、今の `var.environment` の map に、`enabled` のときだけ OTel の env を `merge` してから list にする。

```yaml
processors:
  tail_sampling:
    decision_wait: 30s
    decision_wait_after_root_received: 1s
    num_traces: 10000
    policies:
      - name: drop-health-check
        type: drop
        drop:
          drop_sub_policy:
            - name: health-check
              type: ottl_condition
              ottl_condition:
                error_mode: ignore
                span:
                  - IsMatch(span.attributes["url.path"], "^/api/health(/|$)")
      - name: keep-errors
        type: status_code
        status_code:
          status_codes: [ERROR]
      - name: keep-percentage
        type: probabilistic
        probabilistic:
          hash_salt: project-template
          sampling_percentage: ${traces_sampling_percentage}
  transform/strip-url-query:
    error_mode: ignore
    trace_statements:
      - replace_pattern(span.attributes["url.full"], "\\?.*$", "")
  redaction:
    allow_all_keys: true
    blocked_key_patterns:
      - (?i).*(password|token|secret|authorization|cookie).*
    blocked_values:
      - "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}"
      - "eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+"
      - "(?i)bearer\\s+[A-Za-z0-9._~+/=-]+"
    summary: info
```

`num_traces` の値、`drop` の書き方、属性の名前は、動作確認で確かめてから決める。カード番号の正規表現は、主なブランドの先頭の数字と桁数で書く。

</details>

## 動作確認

- `terraform plan`（dev・prd・min）で、ECS の task definition に差分が出ない（`enabled = false`）。差分が出ると、apply したときに Terraform の `:latest` のイメージで新しい revision ができ、cron が次の実行からそれで動くので、差分が消えるまで apply しない
- dev で、手元だけ `ecs_api` の `otel_collector.enabled` を true にして `terraform plan` し、次を確かめてから戻す（コミットしない）
  - task definition のコンテナが 2 つで、アプリが `[0]`、Collector が `[1]`
  - アプリの `environment` に OTel の 3 つの env があり（`OTEL_TRACES_SAMPLER` が無い）、`dependsOn` が Collector の `START`
  - Collector の `essential` が false、`command` と `OTEL_COLLECTOR_CONFIG` が入っていて、`sampling_percentage` に変数の値が入っている
- `OTEL_COLLECTOR_CONFIG` の YAML を手元のファイルに書き出し、同じ版のイメージで `validate --config=<ファイル>` に通すと、エラーにならない（`batch` processor の警告・エラーも出ない）
- 同じ版のイメージを手元で起動し（receiver の待ち受けだけ `--set` でコンテナの外から届くようにし、`debug` は `verbosity: detailed` にする）、api の `OTEL_EXPORTER_OTLP_ENDPOINT` をそこに向けて、`debug` の出力で確かめる
  - `traces_sampling_percentage = 0` で、500 を返すリクエスト（DB を止めて `/api/health/ready` 以外の DB を読む API を呼ぶなど）のトレースは出て、200 のトレースは出ない
  - `traces_sampling_percentage = 100` で、200 のトレースも出る。`/api/health` と `/api/health/ready` のトレースは、どちらでも出ない
  - `telemetrygen` で、email・JWT・`Bearer xxx`・カード番号を属性とログの本文に入れて送ると、伏せられて出る。キーが `password`・`x-api-token` の属性の値も伏せられる。UUID・13 桁の時刻の数字は伏せられない
  - 外への HTTP の span の URL から、クエリ文字列が消えている
  - トレースを送った直後に Collector に SIGTERM を送ると、`decision_wait` を待たずに決めて出してから止まる
  - root の span が届いたトレースが、`decision_wait`（30 秒）を待たずに 1 秒ほどで出る
- `enabled = true` で `environment_name` を渡さないと、`terraform plan` が validation で止まる。`traces_sampling_percentage = 101`・`-1` でも止まる（境界値として `0` と `100` は通る）
- deploy の workflow は変えない。cron は `containerDefinitions[0]` の image を書き換え、api・worker はコンテナ名を指定して書き換えるので、Collector を足してもアプリの image だけが変わる（task definition を JSON にして、workflow の jq と同じ式を手元で当てて確かめる）
- module の README に、有効にするときの順番を書く: `terraform apply` の後、cron の次の実行より前に deploy を流す（cron の Scheduler は family の最新の revision で起動し、Terraform の revision は `:latest` を指すため）。api・worker のサービスは task definition の変更を無視するので、Collector が動くのは次の deploy から
