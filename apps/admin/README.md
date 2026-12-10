# Admin Dashboard

Next.js 16 (App Router) を使用した管理画面アプリケーション

## 目次

- [概要](#概要)
  - [技術スタック](#技術スタック)
- [ローカルで Google でサインインする](#ローカルで-google-でサインインする)
- [アーキテクチャ](#アーキテクチャ)
  - [Route Group の構成](#route-group-の構成)
  - [ディレクトリ構成](#ディレクトリ構成)
  - [依存の方向](#依存の方向)
  - [設計原則](#設計原則)
  - [コンポーネントの分類基準](#コンポーネントの分類基準)
- [デモ](#デモ)
- [API 設計方針](#api-設計方針)
  - [API 通信方式](#api-通信方式)

## 概要

[TailAdmin](https://github.com/TailAdmin/free-nextjs-admin-dashboard) をベースに構築した管理画面ダッシュボードです。

- **ベースプロジェクト**: [TailAdmin Free Next.js Admin Dashboard](https://github.com/TailAdmin/free-nextjs-admin-dashboard)
- **プレビュー**: [https://nextjs-free-demo.tailadmin.com](https://nextjs-free-demo.tailadmin.com)
- **公式サイト**: [https://tailadmin.com](https://tailadmin.com)

### 技術スタック

- Next.js 16.x (App Router)
- React 19
- TypeScript
- Tailwind CSS v4
- ApexCharts（グラフ）・FullCalendar（カレンダー）・jvectormap（地図）・react-dropzone（ファイルのドロップ）はデモだけが使う（[デモ](#デモ)）

## ローカルで Google でサインインする

手順は [`docs/setup/admin.md`](../../docs/setup/admin.md)。画面を見るだけなら Google の設定は要らず、サインイン画面の「dev admin でログイン」で入れる。

## アーキテクチャ

### Route Group の構成

- **`(auth)/`** - 認証ページ（サイドバーなし、専用レイアウト）
- **`(dashboard)/`** - 管理画面（サイドバー + ヘッダー付きレイアウト）

### ディレクトリ構成

```
src/
  app/                        # ルーティング + ページ構成（薄く保つ）
    (auth)/                   # 認証ページ（サイドバーなし、専用レイアウト）
      demo/                   #   デモ（フォームの見本）
    (dashboard)/              # 管理画面（サイドバー + ヘッダー付きレイアウト）
      demo/                   #   デモ（TailAdmin の画面と UI 部品の見本。URL は /demo/...）
  components/
    ui/                       # 汎用UIコンポーネント（Button, Input等）
    layout/                   # レイアウト系（AppHeader, AppSidebar, Backdrop等）
    features/                 # 機能固有のUIコンポーネント
      {feature}/              #   例: auth/GoogleSignInButton.tsx, header/UserDropdown.tsx
    demo/                     # デモだけが使う部品・CSS・サイドバーの項目
  features/                   # ロジックのみ（レンダリングなし）
    {feature}/
      {feature}.actions.ts    #   Server Action（複数ページで完全に同一のものだけ）
      {feature}.api.ts        #   API通信（Server Component側でのfetch）
      {feature}.context.tsx   #   状態管理（React Context）
      {feature}.entity.ts     #   型・エンティティ
  hooks/                      # 共有カスタムフック
  icons/                      # SVGアイコン（@svgr/webpack）
  libs/                       # ユーティリティ（APIクライアント等）
```

### 依存の方向

```
app/ → components/ → features/(ロジック)
                   → hooks/
                   → icons/
```

上位から下位への一方向のみ。`features/`（ロジック）はUIに依存しない。

### 設計原則

| 原則 | 内容 |
|---|---|
| **ルートファイルは薄く** | `app/`にはビジネスロジックを書かず、コンポーネントの組み合わせのみ |
| **features/ = ロジック層** | 状態管理・型定義を機能単位で凝集。レンダリングは持たない |
| **components/ = UI層** | 見た目を担当。`features/`のロジックはprops経由で受け取る |
| **状態管理はfeatures内** | Context等のstateは各featureに配置 |

### コンポーネントの分類基準

| 層 | 配置するもの | 依存ルール |
|---|---|---|
| **ui/** | propsだけで動く汎用パーツ。ビジネスロジックを持たない | 他の層に依存しない |
| **features/** | 特定のドメイン・機能に紐づくコンポーネント | `ui/`と`layout/`を使ってよい |
| **layout/** | ページの構造やレイアウトを決めるコンポーネント | `ui/`を使ってよい |

**判断基準:** ドメイン知識なしで動く → `ui/` / レイアウト系 → `layout/` / それ以外 → `features/{domain}/`

## デモ

TailAdmin の画面（EC のダッシュボード・カレンダー・フォーム / テーブル / UI 部品 / グラフの見本・サインアップ画面など）は、URL `/demo/...` の下にまとめている。サイドバーでは「デモ」の見出しの下に並ぶ。UI 部品の使い方の見本として残しているので、実プロジェクトで要らなくなったら消す（手順は [`CLAUDE.md`](./CLAUDE.md) の「デモを消す手順」）。


土台（`src/components/ui/` など）はデモを import しない。lint（`import/no-restricted-paths`）で強制しているので、デモを消しても土台は壊れない。

route group（`(demo)`）ではなく URL も `/demo` に分けているのは、デモの `/profile`（プロフィールの見本）などが土台の画面と同じ URL になってぶつかるため。

## API 設計方針

- Admin が利用する API はすべて `/api/admin/` プレフィックスを付与する
- ローカルは docker compose の Postgres / Redis と seed のデータで動かす（seed で dev 用の admin も入る。手順は [`docs/setup/admin.md`](../../docs/setup/admin.md)）

### API 通信方式

ブラウザから Express API を直接 fetch しない。Next.js の Server Components / Server Actions / Route Handlers を経由してサーバー間通信する。

**メリット:**
- CORS 設定が不要（サーバー間通信のため）
- 認証トークンをサーバー側で管理できる
- Express API を内部ネットワークに閉じられる

#### データ取得（GET）

| 用途 | 方式 | 例 |
|------|------|----|
| ページの初期データ表示 | Server Component で `apiClient.get()` | ダッシュボード、一覧テーブル |
| Client Component からの動的データ取得 | Route Handler (`app/api/*/route.ts`) | タブ切替、検索、モーダル内の詳細取得 |

#### データ変更（POST/PUT/DELETE）

| 用途 | 方式 | 例 |
|------|------|----|
| フォーム送信・ボタンによる CRUD | Server Action (`"use server"`) | 作成・更新・削除モーダル |
| Server Action が適さない場合 | Route Handler | ファイルアップロード等 |

