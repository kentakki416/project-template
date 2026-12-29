# PR 6 — infra: ECS の Collector のサイドカー（どの環境も無効）

## 何をするか

`infra/terraform/aws/modules/ecs-workload` に、OTel Collector のサイドカーを足せる変数 `otel_collector` を足す。dev・prd・min の api・worker・cron には変数を渡すが、どれも `enabled = false` のままにし、今の AWS の環境は変えない。PR 3 の、アプリが `OTEL_EXPORTER_OTLP_ENDPOINT` で SDK を起動する作りが前提。

## 対象

- [2-design.md](../2-design.md) の「AWS（ECS の Collector のサイドカー）」「アプリ → Collector の送り方」「Collector → 送り先の送り方」（D6 の回答 c・D7 の回答 b）
- module: `ecs-workload`。env: `dev`・`prd`・`min` の `ecs_api`・`ecs_worker`・`ecs_cron`（`ecs_migration`・`ecs_dwh_migration` には渡さない）

## 処理の流れ

1. `variables.tf` に `otel_collector` を足す。`object({ enabled = bool, environment_name = optional(string), traces_sampler_ratio = optional(number, 1.0) })`、既定は `{ enabled = false }`。`enabled` が true なら `environment_name` が必須、`traces_sampler_ratio` は 0 以上 1 以下、を validation で止める
2. module に Collector の設定のテンプレート `otel-collector.yaml.tftpl` を置く
   1. receivers: `otlp` の `http` を `localhost:4318` だけで待つ
   2. processors: `memory_limiter`（`check_interval: 1s`、`limit_mib: 100`）
   3. exporters: `debug`（`verbosity: basic`）
   4. service.pipelines: traces・metrics・logs のそれぞれで `otlp` → `memory_limiter` → `debug`
3. `main.tf` の `container_definitions` を、アプリのコンテナと、`enabled` のときだけ Collector のコンテナを並べる形にする
   1. アプリは `containerDefinitions[0]` のまま。`enabled` のときだけ、`environment` に `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`・`OTEL_RESOURCE_ATTRIBUTES=deployment.environment.name=<environment_name>`・`OTEL_TRACES_SAMPLER=parentbased_traceidratio`・`OTEL_TRACES_SAMPLER_ARG=<traces_sampler_ratio>`・`OTEL_LOG_LEVEL=warn` を足し、`dependsOn = [{ containerName = "otel-collector", condition = "START" }]` を足す
   2. Collector は `name = "otel-collector"`、GHCR の contrib のイメージ（版を固定。module の `locals` に置く）、`essential = false`、`command = ["--config=env:OTEL_COLLECTOR_CONFIG"]`、`environment` に `OTEL_COLLECTOR_CONFIG = templatefile(...)`、`logConfiguration` はアプリと同じ log group で `awslogs-stream-prefix = "otel-collector"`
   3. `enabled = false` のときは、今と同じ JSON になる（差分が出ない）こと
4. env の `dev`・`prd`・`min` の `main.tf` で、`ecs_api`・`ecs_worker`・`ecs_cron` に `otel_collector` を渡す。どれも `enabled = false`。`environment_name` は環境名、`traces_sampler_ratio` は dev `1.0`、prd `0.1`、min は渡さない（既定）
5. module の README（無ければ `variables.tf` の description）に、`otel_collector` の意味と、送り先を決めたときにすること（設定のテンプレートの exporters を書き換える・API キーを Collector のコンテナにだけ渡す・`enabled` を true にする）を書く
6. `docs/tech-stack/opentelemetry.md` に、AWS では Collector を ECS のサイドカーとして置くことと、その理由を書く
   1. 理由: アプリは同じタスクの `localhost:4318` に送るだけで済む。送り先の API キーを Collector のコンテナにだけ渡せる。送り先を替えるときは Collector の設定だけを変える
   2. 「何に使っているか」の図の Collector の箱を「ローカルは ClickStack の中、ECS はサイドカー」にする
   3. 有効にする手順は書かず、module の README（5）を指す
7. ルートの `CLAUDE.md` の「インフラ」に、ECS では OTel の Collector をアプリのタスクのサイドカーとして置く（今はどの環境も無効）ことを 1 行足す
8. `terraform fmt`・`terraform validate`

## 変えるファイル

| ファイル | 新規・変更 | 要点 |
|---|---|---|
| `infra/terraform/aws/modules/ecs-workload/variables.tf` | 変更 | `otel_collector` |
| `infra/terraform/aws/modules/ecs-workload/main.tf` | 変更 | コンテナの並び、env、`dependsOn` |
| `infra/terraform/aws/modules/ecs-workload/otel-collector.yaml.tftpl` | 新規 | Collector の設定 |
| `infra/terraform/aws/env/{dev,prd,min}/main.tf` | 変更 | `otel_collector` を渡す（無効） |
| `docs/tech-stack/opentelemetry.md` | 変更 | ECS ではサイドカーに置くことと理由、図の Collector の箱 |
| `CLAUDE.md` | 変更 | 「インフラ」に Collector のサイドカーを 1 行 |

<details><summary>コード例</summary>

```hcl
locals {
  otel_collector_container = {
    name      = "otel-collector"
    image     = local.otel_collector_image
    essential = false
    command   = ["--config=env:OTEL_COLLECTOR_CONFIG"]
    environment = [{
      name  = "OTEL_COLLECTOR_CONFIG"
      value = templatefile("${path.module}/otel-collector.yaml.tftpl", {})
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

</details>

## 動作確認

- `terraform plan`（dev・prd・min）で、ECS の task definition に差分が出ない（`enabled = false`）。差分が出ると、apply したときに Terraform の `:latest` のイメージで新しい revision ができ、cron が次の実行からそれで動くので、差分が消えるまで apply しない
- dev で、手元だけ `ecs_api` の `otel_collector.enabled` を true にして `terraform plan` し、次を確かめてから戻す（コミットしない）
  - task definition のコンテナが 2 つで、アプリが `[0]`、Collector が `[1]`
  - アプリの `environment` に OTel の 5 つの env があり、`dependsOn` が Collector の `START`
  - Collector の `essential` が false、`command` と `OTEL_COLLECTOR_CONFIG` が入っている
  - `OTEL_COLLECTOR_CONFIG` の YAML を手元で `otelcol-contrib validate --config=<ファイル>`（同じ版のイメージを `docker run` する）に通すと、エラーにならない
- `enabled = true` で `environment_name` を渡さないと、`terraform plan` が validation で止まる。`traces_sampler_ratio = 1.5` でも止まる（境界値として `0` と `1` は通る）
- deploy の workflow は変えない。cron は `containerDefinitions[0]` の image を書き換え、api・worker はコンテナ名を指定して書き換えるので、Collector を足してもアプリの image だけが変わる（task definition を JSON にして、workflow の jq と同じ式を手元で当てて確かめる）
- module の README に、有効にするときの順番を書く: `terraform apply` の後、cron の次の実行より前に deploy を流す（cron の Scheduler は family の最新の revision で起動し、Terraform の revision は `:latest` を指すため）。api・worker のサービスは task definition の変更を無視するので、Collector が動くのは次の deploy から
