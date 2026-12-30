# apps/mobile

Expo + React Native アプリケーション。expo-router によるファイルベースルーティング。

## Commands

```bash
pnpm start        # Expo dev server
pnpm android      # Android で起動
pnpm ios          # iOS で起動
```

## アーキテクチャ

- ファイルベースルーティング: `src/app/` ディレクトリ
- ナビゲーション: React Navigation（bottom tabs）
- テーマ: `@react-navigation/native`
- 型・スキーマは `@repo/api-schema` から import し、**ローカルで定義しない**（理由は [README](./README.md#api型の利用ルール)）

## 環境変数

検証は `src/env.ts` に Zod スキーマをインラインで定義（他 app と同じ方針）。参照は必ず `import { env } from "@/env"` を経由する（`process.env.EXPO_PUBLIC_*` の直参照は ESLint の `no-restricted-syntax` で禁止）。

| 変数 | 必須 | デフォルト | 説明 |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | yes | - | Express API の origin。開発では LAN の IP にする（例: `http://192.168.3.13:8080`） |

値は `.env.local` に置く（Expo が自動で読み込む）。

**`EXPO_PUBLIC_*` に秘密の値を置かない。** 秘密の値は API 側の env に置き、Express API を通して扱う。`.env.local` は公開してよい値しか入らないので、dotenvx で暗号化しない。

他 app との差分は 2 点（理由は `src/env.ts` の、それぞれの行の直前）:

- **`safeParse(process.env)` ではなく、キーを 1 つずつ書いて渡す**
- **`process.exit(1)` ではなく throw する**。module scope の throw は、dev では LogBox の redbox、release では起動時のクラッシュになる

なお `process.env.EXPO_OS` は Expo が platform 名へ置換するビルド時定数（開発者が設定する env ではない）なので `src/env.ts` の管理対象外。

## EAS によるビルド・公開

[EAS (Expo Application Services)](https://docs.expo.dev/eas/) を使ってアプリをビルド・公開できます。

### セットアップ

```bash
# EAS CLI をグローバルにインストール
npm install -g eas-cli

# Expo アカウントにログイン
eas login

# プロジェクトを Expo に紐付け（初回のみ）
eas init
```

### ビルドプロファイル

`eas.json` に3つのプロファイルが定義されています。

| プロファイル | 用途 | 配布方法 |
|---|---|---|
| `development` | 開発ビルド（dev client） | 内部配布 |
| `preview` | テスト・レビュー用ビルド | 内部配布 |
| `production` | ストア公開用ビルド | ストア |

### ビルド

```bash
# 開発ビルド（iOS + Android）
pnpm eas:build:dev

# プレビュービルド（iOS + Android）
pnpm eas:build:preview

# 本番ビルド（iOS + Android）
pnpm eas:build:prod

# プラットフォーム別ビルド
pnpm eas:build:ios
pnpm eas:build:android
```

### ストアへの提出

```bash
# iOS（App Store Connect）
pnpm eas:submit:ios

# Android（Google Play Console）
pnpm eas:submit:android
```

提出前に `eas.json` の `submit.production` セクションを設定してください。

- **iOS**: `appleId`, `ascAppId`, `appleTeamId` を設定
- **Android**: `serviceAccountKeyPath` に Google Play サービスアカウントキーのパスを設定

### OTA アップデート (EAS Update)

JavaScript バンドルのみの変更であれば、ストアを経由せずにアップデートを配信できます。

```bash
pnpm eas:update
```
