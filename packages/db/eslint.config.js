const baseConfig = require("@repo/eslint-config")

module.exports = [
  ...baseConfig,
  {
    ignores: ["drizzle/**"],
  },
  // migrate/ のコマンドはライブラリの build（src/ → dist/）に含めないため、型情報は migrate/tsconfig.json から取る
  {
    files: ["migrate/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: "./migrate/tsconfig.json",
      },
    },
    settings: {
      "import/resolver": {
        typescript: {
          alwaysTryTypes: true,
          project: "./migrate/tsconfig.json",
        },
      },
    },
  },
]
