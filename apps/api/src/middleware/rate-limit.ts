import rateLimit from "express-rate-limit"

/**
 * 上限の 1 分 300 リクエストは、画面が複数の API を並べて呼んでも超えず、機械的な連打は止める値。
 * カウントはインスタンスごとのメモリに持つので、複数のインスタンスでは上限がインスタンス数倍になる（厳密に絞るなら Redis のストアか WAF を使う）
 */
export const apiRateLimiter = rateLimit({
  legacyHeaders: false,
  limit: 300,
  message: { error: "Too many requests", status_code: 429 },
  standardHeaders: "draft-7",
  windowMs: 60 * 1000,
})
