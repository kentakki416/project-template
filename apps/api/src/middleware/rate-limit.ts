import rateLimit from "express-rate-limit"

/**
 * IP ごとのリクエストを 1 分に 300 までにし、超えたら 429 を返す。
 * カウントはインスタンスごとのメモリに持つので、複数のインスタンスでは上限がインスタンス数倍になる（厳密に絞るなら Redis のストアか WAF を使う）
 */
export const apiRateLimiter = rateLimit({
  legacyHeaders: false,
  /**
   * 画面が複数の API を並べて呼んでも超えず、機械的な連打は止める値
   */
  limit: 300,
  message: { error: "Too many requests", status_code: 429 },
  standardHeaders: "draft-7",
  windowMs: 60 * 1000,
})
