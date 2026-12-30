import Redis, { type RedisOptions } from "ioredis"

export type RedisClientConfig = {
  url: string
  options?: RedisOptions
  /**
   * 接続のエラーを受け取る関数。省略すると console.error に出す
   */
  onError?: (error: Error) => void
}

/**
 * config の URL と options で Redis への新しい接続を作り、接続のエラーを onError に渡すリスナを登録する。呼ぶたびに別の接続を作る
 */
export const createRedisClient = (config: RedisClientConfig): Redis => {
  const client = new Redis(config.url, config.options ?? {})
  // リスナが無いと、ioredis が直接 emit する一部のエラーで例外が投げられてプロセスが落ちるので、省略時もリスナを張る
  const onError = config.onError ?? ((error: Error): void => {
    console.error("[redis] connection error:", error.message)
  })
  client.on("error", onError)
  return client
}
