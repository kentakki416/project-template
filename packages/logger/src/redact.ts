import type { LogMetadata } from "./interface"

/**
 * ログ出力時にマスクする機密キー。
 * accessToken / refreshToken / password などをうっかり metadata に含めても
 * 平文で出力されないようにするためのデフォルトの除外キー集合。
 */
export const REDACT_KEYS = [
  "accessToken",
  "authorization",
  "password",
  "refreshToken",
  "secret",
  "token",
] as const

const REDACTED = "[REDACTED]"

const REDACT_KEYS_LOWER = new Set<string>(
  REDACT_KEYS.map((key) => key.toLowerCase()),
)

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g

const JWT_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g

const BEARER_TOKEN_PATTERN = /(\bbearer\s+)[A-Za-z0-9._~+/=-]+/gi

/**
 * 13〜19 桁の数字（間に 1 つずつのスペース・ハイフンを許す）。前後にさらに数字が続く並びは、全体が 1 つの番号なので候補にしない
 */
const CARD_NUMBER_CANDIDATE_PATTERN = /(?<!\d[ -]?)\d(?:[ -]?\d){12,18}(?![ -]?\d)/g

/**
 * 伏せる値が入りうる文字列か。ログのたびに走るので、当たらない文字列には、ほかの正規表現を当てずに返す
 */
const MAY_CONTAIN_SENSITIVE_TEXT_PATTERN = /@|eyJ|bearer|\d(?:[ -]?\d){12}/i

/**
 * 数字の並びが Luhn の検査に通るかを返す
 */
const isLuhnValid = (digits: string): boolean => {
  let sum = 0
  for (let index = 0; index < digits.length; index += 1) {
    const digit = Number(digits[digits.length - 1 - index])
    const weightedDigit = index % 2 === 1 ? digit * 2 : digit
    sum += weightedDigit > 9 ? weightedDigit - 9 : weightedDigit
  }
  return sum % 10 === 0
}

/**
 * 数字の並び（区切りを除いたもの）がカード番号かを返す。主なブランド（Visa・Mastercard・Amex・JCB・Diners・Discover）の先頭の数字
 * （3〜6、2221〜2720）で始まり、Luhn の検査に通るものをカード番号とする
 */
const isCardNumber = (digits: string): boolean => {
  /**
   * Luhn だけでは、13 桁以上の ID や時刻（ミリ秒の epoch）の 1 割が通ってしまう。先頭の数字で絞り、1 で始まる時刻などを外す
   */
  const prefix = Number(digits.slice(0, 4))
  const hasBrandPrefix = /^[3-6]/.test(digits) || (prefix >= 2221 && prefix <= 2720)
  return hasBrandPrefix && isLuhnValid(digits)
}

/**
 * 文字列の中の email・JWT・Bearer トークン（`Bearer` の後の部分）・カード番号を `[REDACTED]` にした文字列を返す。ほかの部分は残す
 */
export const redactSensitiveText = (text: string): string => {
  if (!MAY_CONTAIN_SENSITIVE_TEXT_PATTERN.test(text)) {
    return text
  }
  return text
    .replace(JWT_PATTERN, REDACTED)
    .replace(BEARER_TOKEN_PATTERN, `$1${REDACTED}`)
    .replace(EMAIL_PATTERN, REDACTED)
    .replace(CARD_NUMBER_CANDIDATE_PATTERN, (candidate) =>
      isCardNumber(candidate.replace(/[ -]/g, "")) ? REDACTED : candidate,
    )
}

/**
 * pino の redact に渡す、機密キー（REDACT_KEYS）のパスを作る。top-level（例: `password`）と 1 階層ネスト（例: `*.password`）の両方をカバーする
 */
export const buildPinoRedactPaths = (): string[] =>
  REDACT_KEYS.flatMap((key) => [key, `*.${key}`])

/**
 * 値の中の機密キー（REDACT_KEYS。大文字小文字を区別しない）の値を `[REDACTED]` にし、ほかの文字列の中の email・JWT などを
 * redactSensitiveText で伏せた写しを、配列・オブジェクトの中までたどって返す
 */
const redactValue = (value: unknown): unknown => {
  if (typeof value === "string") {
    return redactSensitiveText(value)
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item))
  }
  if (value !== null && typeof value === "object") {
    const redactedObject: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value)) {
      redactedObject[key] = REDACT_KEYS_LOWER.has(key.toLowerCase())
        ? REDACTED
        : redactValue(child)
    }
    return redactedObject
  }
  return value
}

/**
 * metadata の中の機密キーの値と、文字列の中の email・JWT などを伏せたコピーを返す。metadata が無ければそのまま返す
 */
export const redactMetadata = (
  metadata?: LogMetadata,
): LogMetadata | undefined => {
  if (!metadata) {
    return metadata
  }
  return redactValue(metadata) as LogMetadata
}
