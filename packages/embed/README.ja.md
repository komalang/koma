# @komalang/embed

あらゆる Web ページに置ける Koma の試用埋め込みです。`<koma-preview>` は Koma テキストを 1 ページずつ描き、`<koma-editor>` は `koma` コマンドと同じ色分けと検査で編集でき、`<koma-playground>` はその二つを組み合わせます。フレームワークに依存しない標準のカスタム要素で、スタイルは Shadow Root に閉じ込められ、ページは専用のフレームで描きます。詳しくは [komalang.org](https://komalang.org) をご覧ください。

[English README](README.md)

> このパッケージはまだ公開していません。名前、ライセンス、ホスティングするかどうかは未定です。

## ファイルを配信する

パッケージは静的ファイルのフォルダー `dist/` です。自分のサイト、または管理している別のオリジンにコピーし、モジュールスクリプト 1 行で読み込みます：

```html
<script type="module" src="/koma-embed/loader.js"></script>
```

フォルダーはそのまま配信してください。`loader.js` は自分と同じ場所からチャンクと `frame.html` を探すため、バンドラーには通さず、`dist/` を静的アセットとしてコピーします。埋め込みが画面に入るか触れられるまでは何も読み込まず、埋め込みのないページはほかのスクリプトを読み込みません。

## サンプルを埋め込む

```html
<koma-playground file="orchard.koma">
  <script type="text/koma">
    ===
    title: 果樹園メモ
    lang: ja
    theme: default
    ===

    +++

    [title: 梨は遅く熟す]
    [main:
      - 北の畑に 12 列。
    ]
  </script>
  <img src="orchard-1.svg" alt="「梨は遅く熟す」という題のスライド" />
</koma-playground>
```

スクリプトが無効でも、テキストと画像は読めます。画像は `koma export` が描いたページです。フレームは、読者がテキストを編集したときか、画像のないページを開いたときにだけ読み込みます。

| 属性 | 意味 |
| --- | --- |
| `src` | 子の `<script type="text/koma">` や `<pre>` の代わりに読む `.koma` ファイル |
| `lang` | `en` または `ja`。既定はページの言語 |
| `base` | サンプルの画像やファイルの場所。既定はページのアドレス |
| `appearance` | 操作部分の `light` または `dark`。既定は読者の設定 |
| `file` | プレイグラウンドが表示するファイル名 |
| `bare` | 見出しとファイル名を出さず、短い編集のヒントを出すプレイグラウンド |
| `source-first` | 広い幅でソースを左に置くプレイグラウンド |

`<koma-editor>` は入力が落ち着いたあと、テキストを添えて `koma-change` を送ります。`<koma-preview>` はページ数を添えて `koma-drawn` を送ります。

## 別のオリジンから配信する

フォルダーは、埋め込むページとは別のオリジン（例：`https://assets.example.test/koma-embed/`）から配信できます。埋め込みとフレームは互いのオリジンにだけ書き込み、互いのメッセージだけを読みます。

- ページはスクリプトをクロスオリジンのモジュールとして読み込むため、フォルダーのスクリプトには `Access-Control-Allow-Origin` を付けます。
- 埋め込むページが `frame.html` をフレームに入れられるようにします。`X-Frame-Options` は付けず、`frame-ancestors` にそのページを挙げます。
- フレームはサンプルの画像やファイルを、ページのオリジンにある `base` から読みます。画像はそのままで読めます。データやテーマなど、テキストが読むファイルには、そのオリジンからの CORS が必要です。

## Content Security Policy

埋め込むページには、インラインスクリプト、インラインスタイル、`unsafe-eval` のいずれも要りません。フォルダーが `https://assets.example.test` にある場合：

```text
script-src 'self' https://assets.example.test; frame-src https://assets.example.test
```

`https://course.example.test` のページに埋め込む場合、フォルダーは `frame.html` に次のポリシーを付けられます：

```text
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://course.example.test; font-src 'self' blob: data:; connect-src 'self' blob: data: https://course.example.test; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors https://course.example.test
```

## プライバシー

埋め込みが読み込むのは、ページ自身のファイルとこのフォルダーだけです。アクセス解析は含まず、komalang.org やほかの第三者には一切リクエストしません。

## ライセンス

パッケージ自体のライセンスは未定です。第三者のライセンス表示は `dist/notices.txt` にあります。Noto CJK のフォント断片は SIL Open Font License 1.1 です（`dist/fonts/cjk/OFL.txt`）。

## 開発

このパッケージは Koma リポジトリーの `packages/koma/src/embed/` からビルドします。ルートで実行します：

```sh
npm run embed:build       # ローダー、チャンク、フレーム、フォント断片、ライセンス表示（dist/）
npm run embed:pack-check  # パッケージ化し、ファイルを検査し、リポジトリー外にインストールして別オリジンから埋め込みを動かす
```
