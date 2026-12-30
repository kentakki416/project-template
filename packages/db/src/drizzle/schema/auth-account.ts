import { sql } from "drizzle-orm"
import { check, foreignKey, index, integer, pgTable, serial, text, uniqueIndex } from "drizzle-orm/pg-core"

import { AUTH_PROVIDERS } from "@repo/domain"

import { timestamps } from "./columns"
import { users } from "./user"

/**
 * ユーザーのログイン方法（provider と providerAccountId の組で一意で、1 人が複数持てる）。OAuth の access token・refresh token は保存せず、ログイン後はアプリが発行する JWT で認証する
 */
export const authAccounts = pgTable(
  "auth_accounts",
  {
    id: serial("id").primaryKey(),
    provider: text("provider", { enum: AUTH_PROVIDERS }).notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    userId: integer("user_id").notNull(),
    ...timestamps,
  },
  (table) => [
    check(
      "auth_accounts_provider_check",
      sql`${table.provider} IN (${sql.join(AUTH_PROVIDERS.map((provider) => sql`${provider}`), sql`, `)})`,
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [users.id],
      name: "auth_accounts_user_id_fkey",
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    index("auth_accounts_user_id_idx").on(table.userId),
    uniqueIndex("auth_accounts_provider_provider_account_id_key").on(table.provider, table.providerAccountId),
  ],
)
