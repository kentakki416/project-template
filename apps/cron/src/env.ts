import { z } from "zod"

const cronEnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DATABASE_URL: z.string().url().optional(),
    LOGGER_TYPE: z
      .enum(["pino", "winston", "console", "silent"])
      .default("pino"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    CLEANUP_MEMO_OLDER_THAN_DAYS: z.coerce.number().int().positive().default(90),
    OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
    OTEL_SDK_DISABLED: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .default("false"),
    /**
     * デプロイしたイメージのタグ。OTel の resource の `service.version` に入れる。
     * build arg を渡さずにビルドしたイメージでは空文字になるので、空文字は無いものとして扱う
     */
    SERVICE_VERSION: z.string().optional().transform((value) => value || undefined),
    /**
     * OTLP で送るアプリのログの最低のレベル。stdout に出すログと、SDK 自身のログ（`OTEL_LOG_LEVEL`）には効かない
     */
    TELEMETRY_LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("warn"),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "test" && !env.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "DATABASE_URL is required when NODE_ENV is not 'test'",
        path: ["DATABASE_URL"],
      })
    }
  })

const result = cronEnvSchema.safeParse(process.env)
if (!result.success) {
  console.error("Invalid environment variables:")
  console.error(JSON.stringify(result.error.format(), null, 2))
  process.exit(1)
}

export const env = result.data

export type CronEnv = typeof env
