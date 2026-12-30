/* eslint-disable no-console */
import { parseArgs } from "node:util"

import { normalizeEmail } from "@repo/domain"
import { describeError } from "@repo/errors"
import { DrizzleQueryError } from "drizzle-orm"

import { env } from "../migrate/env"
import { createDrizzleClient } from "../src/drizzle/client"
import { admins } from "../src/drizzle/schema"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/

/**
 * 引数の --email を admins に登録する。既にあれば何もしない
 */
const main = async () => {
  const { values } = parseArgs({ options: { email: { type: "string" } } })
  if (!values.email || !EMAIL_PATTERN.test(values.email)) {
    throw new Error("Usage: admin:create --email <email>")
  }
  const email = normalizeEmail(values.email)

  const db = createDrizzleClient({ url: env.DATABASE_URL })
  try {
    const [created] = await db
      .insert(admins)
      .values({ email })
      .onConflictDoNothing({ target: admins.email })
      .returning({ id: admins.id })
    // email はコマンドの引数としてログに残るので、ここでは重ねて出さず、作った admin の id だけを出す
    console.log(created ? `Created admin (id=${created.id})` : "Admin already exists")
  } finally {
    await db.$disconnect()
  }
}

/**
 * 投げられた値を `エラーの種類: メッセージ` の文字列にする。drizzle-orm のクエリのエラーは、メッセージの代わりに
 * バインド値を除いた SQL を使い、原因のエラーに code があれば足す
 */
const describeErrorWithoutQueryParams = (error: unknown): string => {
  if (!(error instanceof DrizzleQueryError)) return describeError(error)
  const causeCode = (error as { cause?: { code?: unknown } }).cause?.code
  // drizzle-orm のクエリのエラーは、message に失敗したクエリのバインド値（入力した email）を入れるので、message の代わりに query を使う
  const summary = `${error.name}: Failed query: ${error.query}`
  return causeCode === undefined ? summary : `${summary} (cause code: ${String(causeCode)})`
}

main().catch((error: unknown) => {
  // error をそのまま出すと、drizzle-orm のクエリのエラーの params と stack（message を含む）に入った email も出る
  console.error(describeErrorWithoutQueryParams(error))
  process.exit(1)
})
