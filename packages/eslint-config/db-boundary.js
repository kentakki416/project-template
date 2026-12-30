/**
 * Drizzle のテーブル定義と演算子を、repository 層の外から `@repo/db` で import させない flat config。止められるのは直接の import だけで、repository の interface の戻り値から型が伝わるのは止められない
 */

/**
 * repository 層の外から import してよい `@repo/db` の export。テーブルを足したときに直さなくても制限の対象になるよう、禁止リストではなく許可リストにしている
 */
const ALLOWED_DB_IMPORT_NAMES = [
  // composition root で client を作る factory
  "createDrizzleClient",
  "DrizzleClientConfig",
  // DI の型注釈と、終了時の $disconnect() で使う
  "DrizzleClient",
]

const RESTRICTED_IMPORT_MESSAGE =
  "Drizzle のテーブル定義は repository 層の内側に閉じる。業務ロジックでは @repo/domain の型を使う"

/**
 * `@repo/db` の型・テーブル定義を直接扱ってよい層。
 * Repository 実装だけが「DB row → domain 型」の変換責務を持つ。
 */
const DB_TYPE_ALLOWED_FILES = ["src/repository/**/*.ts"]

module.exports = [
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              allowImportNames: ALLOWED_DB_IMPORT_NAMES,
              message: RESTRICTED_IMPORT_MESSAGE,
              name: "@repo/db",
            },
          ],
        },
      ],
    },
  },
  {
    files: DB_TYPE_ALLOWED_FILES,
    rules: {
      "no-restricted-imports": "off",
    },
  },
]
