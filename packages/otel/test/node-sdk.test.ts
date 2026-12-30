import { context, ROOT_CONTEXT, SeverityNumber } from "@opentelemetry/api"
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks"
import { suppressTracing } from "@opentelemetry/core"
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http"
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis"
import { UndiciInstrumentation } from "@opentelemetry/instrumentation-undici"
import { InMemoryLogRecordExporter, LoggerProvider } from "@opentelemetry/sdk-logs"
import { afterEach, describe, expect, it, vi } from "vitest"

import { forTesting } from "../src/node-sdk"

const { createInstrumentations, createLogBatchProcessorFromEnv, createResource, readLogBatchProcessorConfigFromEnv } = forTesting

/**
 * SDK に組み込む計装を作り、止めてから返す
 */
const createDisabledInstrumentations = () => {
  const instrumentations = createInstrumentations()
  // 作った時点で計装が有効になり、このファイルで後から読み込むモジュールにも掛かるので、すぐ止める
  instrumentations.forEach((instrumentation) => instrumentation.disable())
  return instrumentations
}

describe("createInstrumentations", () => {
  it("Redis の span には、コマンドの引数を残さず名前だけを残す", () => {
    const instrumentations = createDisabledInstrumentations()
    const ioredisInstrumentation = instrumentations.find(
      (instrumentation): instrumentation is IORedisInstrumentation => instrumentation instanceof IORedisInstrumentation,
    )
    const serializeRedisCommand = ioredisInstrumentation?.getConfig().dbStatementSerializer

    expect(serializeRedisCommand?.("evalsha", ["script-sha", "1", "bull:track-event:1", "{\"text\":\"ユーザーが入力した文章\"}"])).toBe("evalsha")
    expect(serializeRedisCommand?.("auth", ["password"])).toBe("auth")
  })

  it("トレースが止められている間（SDK が送る間）の HTTP の呼び出しだけを、http と undici の計装から外す", () => {
    // context.with で渡したコンテキストを context.active() で読めるように、SDK と同じ AsyncLocalStorage のコンテキストの管理を登録する
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
    try {
      const instrumentations = createDisabledInstrumentations()
      const httpInstrumentation = instrumentations.find(
        (instrumentation): instrumentation is HttpInstrumentation => instrumentation instanceof HttpInstrumentation,
      )
      const undiciInstrumentation = instrumentations.find(
        (instrumentation): instrumentation is UndiciInstrumentation => instrumentation instanceof UndiciInstrumentation,
      )
      const shouldIgnoreHttpRequest = httpInstrumentation?.getConfig().ignoreOutgoingRequestHook

      expect(context.with(suppressTracing(ROOT_CONTEXT), () => shouldIgnoreHttpRequest?.({}))).toBe(true)
      expect(shouldIgnoreHttpRequest?.({})).toBe(false)
      expect(undiciInstrumentation?.getConfig().ignoreRequestHook).toBe(shouldIgnoreHttpRequest)
    } finally {
      context.disable()
    }
  })
})

describe("createResource", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("serviceVersion があれば、service.version に入れる", () => {
    const resource = createResource("abc123def456")

    expect(resource.attributes["service.version"]).toBe("abc123def456")
  })

  it.each([undefined, ""])("serviceVersion が %j なら、service.version を付けない", (serviceVersion) => {
    const resource = createResource(serviceVersion)

    expect(resource.attributes).not.toHaveProperty("service.version")
  })

  it("OTEL_RESOURCE_ATTRIBUTES に service.version があれば、serviceVersion ではなくそちらを使う", () => {
    vi.stubEnv("OTEL_RESOURCE_ATTRIBUTES", "service.version=from-env")

    const resource = createResource("abc123def456")

    expect(resource.attributes["service.version"]).toBe("from-env")
  })
})

describe("readLogBatchProcessorConfigFromEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("OTEL_BLRP_* の 0 より大きい数を、ログの processor の設定に入れる", () => {
    vi.stubEnv("OTEL_BLRP_EXPORT_TIMEOUT", "10000")
    vi.stubEnv("OTEL_BLRP_MAX_EXPORT_BATCH_SIZE", "100")
    vi.stubEnv("OTEL_BLRP_MAX_QUEUE_SIZE", "500")
    vi.stubEnv("OTEL_BLRP_SCHEDULE_DELAY", "2000")

    expect(readLogBatchProcessorConfigFromEnv()).toEqual({
      config: { exportTimeoutMillis: 10000, maxExportBatchSize: 100, maxQueueSize: 500, scheduledDelayMillis: 2000 },
      invalidEnvNames: [],
    })
  })

  it.each(["0", "-1", "abc"])("OTEL_BLRP_MAX_QUEUE_SIZE が %j なら設定に入れず、env の名前を invalidEnvNames に入れる", (rawValue) => {
    vi.stubEnv("OTEL_BLRP_MAX_QUEUE_SIZE", rawValue)

    const { config, invalidEnvNames } = readLogBatchProcessorConfigFromEnv()

    expect(config.maxQueueSize).toBeUndefined()
    expect(invalidEnvNames).toEqual(["OTEL_BLRP_MAX_QUEUE_SIZE"])
  })

})

describe("createLogBatchProcessorFromEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("OTEL_BLRP_MAX_QUEUE_SIZE が 0 でも、ログを捨てずに exporter に送る", async () => {
    vi.stubEnv("OTEL_BLRP_MAX_QUEUE_SIZE", "0")
    const exporter = new InMemoryLogRecordExporter()
    const { processor } = createLogBatchProcessorFromEnv(exporter)
    const loggerProvider = new LoggerProvider({ processors: [processor] })

    loggerProvider.getLogger("test").emit({ body: "送るログ", severityNumber: SeverityNumber.WARN })
    await loggerProvider.forceFlush()

    expect(exporter.getFinishedLogRecords()).toHaveLength(1)
  })
})
