// 申告した時刻が、受け取った時刻より前にずれてよい長さと後にずれてよい長さ。前には送るまでの遅れと端末の時計のずれを、後には時計のずれだけを見込む。
// この範囲を外れる時刻は、時計が狂った端末か作った値とみなす
const MAX_OCCURRED_AT_BEFORE_RECEIVED_MS = 60 * 60 * 1000
const MAX_OCCURRED_AT_AFTER_RECEIVED_MS = 5 * 60 * 1000

/**
 * クライアントが申告したイベントの時刻を、記録に使ってよいかを判定する。
 * 申告した時刻が受け取った時刻の 1 時間前から 5 分後まで（両端を含む）にあれば true を、外れているか読めない日付（Invalid Date）なら false を返す
 */
export const isReportedOccurredAtWithinRange = (reportedOccurredAt: Date, receivedAt: Date): boolean => {
  const offsetFromReceivedMs = reportedOccurredAt.getTime() - receivedAt.getTime()
  // Invalid Date は差が NaN になり、どちらの比較も false になるので false を返す
  return offsetFromReceivedMs >= -MAX_OCCURRED_AT_BEFORE_RECEIVED_MS && offsetFromReceivedMs <= MAX_OCCURRED_AT_AFTER_RECEIVED_MS
}

/**
 * クライアントが申告したイベントの時刻から、記録に使うイベントの時刻を決める。
 * 申告した時刻が isReportedOccurredAtWithinRange の範囲にあれば申告した時刻を、なければ受け取った時刻を返す
 */
export const resolveEventOccurredAt = (reportedOccurredAt: Date, receivedAt: Date): Date =>
  isReportedOccurredAtWithinRange(reportedOccurredAt, receivedAt) ? reportedOccurredAt : receivedAt
