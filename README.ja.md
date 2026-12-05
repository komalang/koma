# @komalang/koma

**Koma** は、スライド・文書・ポスターのためのプレーンテキスト言語です。決定的なレイアウト、数式、グラフ、テーマを備え、Git の差分も読みやすく保てます。このパッケージは言語本体と `koma` コマンドで、Koma 文書の検査・整形・パッケージ化・書き出しを行います。詳しくは [komalang.org](https://komalang.org) をご覧ください。

Koma のスライドを画面上で編集・発表するなら、Web と macOS で使える [KomaDocs](https://komadocs.com/) をご利用ください。

[English README](README.md)

## インストール

Node.js 24 以降が必要です。

```sh
npm i -g @komalang/koma
koma new talk.koma
koma check talk.koma
```

インストールせずに試すこともできます：`npx @komalang/koma check talk.koma`

描画（`export`・`check --layout`）には、コンピューターにインストール済みの Google Chrome・Chromium・Microsoft Edge を使います。パッケージはブラウザーをダウンロードしません。`--browser <path>` または `KOMA_CHROMIUM_EXECUTABLE_PATH` で指定できます。

## コマンド

| コマンド | 用途 |
| --- | --- |
| `koma new <file>` | 新しい文書を作る |
| `koma import <file.md\|file.qmd\|file.tex\|file.html\|file.pptx\|file.odp\|file.pdf>` | Markdown、Marp、Slidev、Quarto、LaTeX Beamer、Reveal.js、remark のスライドや PowerPoint、OpenDocument、PDF のプレゼンテーションを Koma のソースに変換する。画像を保つには `-o <new.komadoc>` を指定する |
| `koma check <file>` | lint と整形の確認をまとめて行う。`--write` で安全な修正を適用する |
| `koma lint <file>` | 問題を報告する |
| `koma format <file>` | 標準形か確認する。`--write` でファイルを更新する |
| `koma parse <file>` | Koma AST を表示する。`--json` はプログラム向けで、AST の版を添える |
| `koma export <file> -o <out>` | HTML・PDF・PowerPoint・ページごとの PNG を書き出す |
| `koma pack <file> -o <out.komadoc>` | 文書と参照するローカルファイル・テーマを 1 つの `.komadoc` にまとめる |
| `koma theme copy` / `koma theme freeze` | 編集できるテーマのコピーを作る、または検証済みのテーマを文書の横に固定する |
| `koma mcp <file>…` | 指定したファイルを stdio で MCP クライアントに提供する |
| `koma lsp` | 問題、整形、アウトライン、補完、ホバーを stdio でエディタに提供する（Language Server） |

言語モデル向けに、`llms.txt`（要約）と `llms-full.txt`（検査済みの例を含む書き方の参照）をパッケージの直下に置いています。[komalang.org/llms.txt](https://komalang.org/llms.txt) でも公開しています。

`koma parse --json` の出力、テーマの `theme.json`、`.komadoc` パッケージの `info.json` の JSON Schema を `schemas/` に置き、`https://komalang.org/schemas/<name>.schema.json` でも公開しています。エディターで補完と検査に使えます。構文木のスキーマは名前に AST の版を持ちます（`koma-parse-v1.schema.json`）。木の形が変わると新しい版のファイルが加わり、古いものも残ります。

すべてのオプションは `koma --help` で確認できます。終了コードは 0 が完了、1 が条件を満たさない、2 が使い方または入出力のエラーです。

## ライブラリー

```ts
import { AST_VERSION, format, lint, parse, type Root } from '@komalang/koma'

const tree: Root = parse(source) // Koma AST（原文の位置を持つ unist の木）
const findings = lint(source)    // リンターが見つける問題すべて
const tidy = format(source)      // 標準の形
```

型はパッケージに含まれます（`index.d.ts`）。`AST_VERSION` は `parse` が作る木の形の版です。

## ライセンス

Koma は Apache License 2.0（`LICENSE`）で提供します。第三者のライセンス表示は `dist/notices.txt` にあります。

## 開発

`.nvmrc` に指定された Node.js を使い、リポジトリーのルートで実行します。

```sh
npm ci
npm test
npm run koma:typecheck    # 公開側の単独型検査
npm run koma:build        # CLI とライブラリー（dist-cli/）、書き出しページ（dist/）
npm run koma:pack-check   # パッケージ化し、内容を検査し、リポジトリー外にインストールして各コマンドを実行する
```

KomaDocs アプリへの実行時・型の依存はありません。パッケージ検査では、チェックアウトの外に tarball をインストールしてライブラリーと CLI を検証します。
