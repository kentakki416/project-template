/**
 * フロント（Next.js・Expo）が import してよい `@repo/*` を `@repo/api-schema` だけにする flat config。server 専用の package が client のバンドルに入らないようにする
 */

/**
 * フロントから import してよい `@repo/*`（package を足しても直さずに済む許可リスト）。`@repo/domain` は日時を `Date` で持ち API の形（文字列）と違い、`@repo/errors` は service 層で使うものなので入れない
 */
const ALLOWED_REPO_PACKAGES = ["@repo/api-schema"]

const RESTRICTED_IMPORT_MESSAGE =
  "フロントは Express API 経由でデータを取得する。共有するのは @repo/api-schema の契約だけ。" +
  "server 専用パッケージ（db / logger / redis / queue / storage）は client bundle に混入するため import しない"

module.exports = [
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@repo/*", ...ALLOWED_REPO_PACKAGES.map((name) => `!${name}`)],
              message: RESTRICTED_IMPORT_MESSAGE,
            },
          ],
        },
      ],
    },
  },
]
