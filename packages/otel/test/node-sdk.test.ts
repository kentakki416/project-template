import { context, ROOT_CONTEXT } from "@opentelemetry/api"
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks"
import { suppressTracing } from "@opentelemetry/core"
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http"
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis"
import { UndiciInstrumentation } from "@opentelemetry/instrumentation-undici"
import { afterEach, describe, expect, it, vi } from "vitest"

import { forTesting } from "../src/node-sdk"

const { createInstrumentations, createResource } = forTesting

/**
 * SDK に組み込む計装を作り、止めてから返す
 */
const createDisabledInstrumentations = () => {
  const instrumentations = createInstrumentations()
  /**
   * 作った時点で計装が有効になり、このファイルで後から読み込むモジュールにも掛かるので、すぐ止める
   */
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
    /**
     * context.with で渡したコンテキストを context.active() で読めるように、SDK と同じ AsyncLocalStorage のコンテキストの管理を登録する
     */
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
