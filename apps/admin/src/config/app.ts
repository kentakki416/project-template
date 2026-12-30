/**
 * アプリの名前・説明・言語・タイムゾーン。client component からも import するので、秘密の値は置かない（env は src/env.ts に置く）
 */
export const appConfig = {
  description: "管理画面",
  lang: "ja",
  locale: "ja-JP",
  name: "Admin",
  timeZone: "Asia/Tokyo",
} as const
