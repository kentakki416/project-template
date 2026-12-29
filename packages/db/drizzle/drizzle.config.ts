import { defineConfig } from "drizzle-kit"

import { databaseUrl, env } from "../migrate/env"

/**
 * パスは packages/db から見た相対パス（package.json の scripts は packages/db で実行される）。
 */
export default defineConfig({
  dbCredentials: {
    url: databaseUrl,
  },
  dialect: "postgresql",
  out: env.DRIZZLE_MIGRATIONS_DIR,
  schema: "./src/drizzle/schema/index.ts",
})
