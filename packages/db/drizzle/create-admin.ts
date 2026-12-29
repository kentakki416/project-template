/* eslint-disable no-console */
import { parseArgs } from "node:util"

import { normalizeEmail } from "@repo/domain"

import { databaseUrl } from "../migrate/env"
import { createDrizzleClient } from "../src/drizzle/client"
import { admins } from "../src/drizzle/schema"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/

/**
 * admins に email を登録する。既にあれば何もしない（何度流しても同じ結果になる）
 */
const main = async () => {
  const { values } = parseArgs({ options: { email: { type: "string" } } })
  if (!values.email || !EMAIL_PATTERN.test(values.email)) {
    throw new Error("Usage: admin:create --email <email>")
  }
  const email = normalizeEmail(values.email)

  const db = createDrizzleClient({ url: databaseUrl })
  try {
    const [created] = await db
      .insert(admins)
      .values({ email })
      .onConflictDoNothing({ target: admins.email })
      .returning({ id: admins.id })
    /**
     * Actions のログに入力の email は残るが、コマンドの出力には重ねない
     */
    console.log(created ? `Created admin (id=${created.id})` : "Admin already exists")
  } finally {
    await db.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
