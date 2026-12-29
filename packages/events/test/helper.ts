/**
 * resolve を外から呼ぶまで終わらない Promise と、その resolve を作る
 */
export const createDeferred = (): { promise: Promise<void>; resolve: () => void } => {
  let resolve: () => void = () => undefined
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

/**
 * いま待っている Promise のコールバック（then・catch・finally）が走り終わるまで、イベントループを 1 周待つ
 */
export const waitForPendingCallbacks = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve))
}
