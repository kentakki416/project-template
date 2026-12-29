# judge-yourself.md

回答があるまで、下の Q に関わる設計・ドキュメント・コードは確定しない。

- 対象: [PR 1 のチケット](tasks/pr1-queue-factory.md)、https://github.com/kentakki416/project-template/pull/166

## Q1 — queue の実装を選ぶ `type: "bullmq"` を、どこに書くか

PR 1 の最初の形では、factory を呼ぶところごとに `type: "bullmq"` と `redis` を書いていた。api の `src/index.ts`・worker の `src/index.ts`・worker の `src/workers/process-memo-worker.ts`・`track-event-worker.ts` の 4 か所になる。worker の 2 つの結線のファイルは、ジョブの処理を結線するだけの場所なのに、BullMQ を使うことまで知っている。設計の「やらないこと」で、実装を選ぶ env は足さないと決めていたが、何か所に書くかは決めていなかった。

| | 選択肢 | メリット | デメリット |
|---|---|---|---|
| a | 今のまま（4 か所に書く） | PR 1 を変えずに済む | BullMQ をやめるとき 4 か所を直す。worker の 2 つのファイルも BullMQ を知ったまま |
| b | 各 app の `src/index.ts` に 1 回だけ書く **（推奨）** | data-warehouse と同じく、どの実装を使うかを決めるのは `src/index.ts` だけになる。worker の 2 つのファイルは実装を知らなくなる | `@repo/queue` から型（`QueueConnection`）を 1 つ公開し、worker の 2 つのファイルの引数の形が変わる |
| c | env（`QUEUE_TYPE`）で選ぶ | data-warehouse と書き方が揃う | 値が `bullmq` の 1 つだけの env が増える。api と worker で別々に設定するので、食い違うとジョブがどこにも届かない |

> **推奨は b。** 積む側（api）と処理する側（worker）は同じ実装でないと、積んだジョブを誰も取り出さない。実装を替えるときに直す場所を、app ごとに 1 か所にするため。

**回答**: b（2026-12-29）。PR 1（#166）で、`QueueConnection` を各 app の `src/index.ts` で 1 回だけ作り、すべての factory に渡す形に直した。[2-design.md の「queue」](2-design.md#queue) とチケットに反映済み。

## 回答があるまでやらないこと

- なし
