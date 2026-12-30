export const PROCESS_MEMO_QUEUE_NAME = "process-memo"

export type ProcessMemoJobData = {
  memoId: number
}

/**
 * メモの処理のジョブの jobId を memoId から作る。同じ memoId の重複 enqueue を防ぐため、同じ memoId なら同じ jobId にする
 */
export const buildProcessMemoJobId = (memoId: number): string =>
  `process-memo-${memoId}`
