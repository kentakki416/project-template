import { z } from "zod"

/**
 * 既定値はローカルの docker compose で動く値にする（.env を置かずに migrate だけで動くように）。
 * AWS では ECS のタスク定義が secret で上書きする。
 *
 * TODO: DB 名は docker-compose.yaml の POSTGRES_DB と合わせてプロジェクト名に変更
 */
const envSchema = z.object({
  DATABASE_URL: z.string().url().default("postgresql://postgres:password@localhost:5433/project-template_dev"),
  /**
   * 指定すると、DATABASE_URL の DB 名をこの名前に置き換える
   */
  DB_NAME: z.string().optional(),
  /**
   * db:migrate が、途中までのフォルダだけを適用するときに差し替える（migrate/migrate.ts）
   */
  DRIZZLE_MIGRATIONS_DIR: z.string().default("./drizzle/migrations"),
})

const result = envSchema.safeParse(process.env)
if (!result.success) {
  console.error("Invalid environment variables:")
  console.error(JSON.stringify(result.error.format(), null, 2))
  process.exit(1)
}

export const env = result.data

/**
 * db の CLI が繋ぐ接続先。DB_NAME があれば DATABASE_URL の DB 名を置き換える
 */
export const databaseUrl = env.DB_NAME
  ? env.DATABASE_URL.replace(/\/[^/?]+(\?|$)/, `/${env.DB_NAME}$1`)
  : env.DATABASE_URL
