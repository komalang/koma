# @komalang/embed

Koma's try-it embeds for any web page: `<koma-preview>` draws Koma text one page at a time, `<koma-editor>` edits it with the same colours and checks as the `koma` command, and `<koma-playground>` puts the two together. They are standard custom elements with no framework, their styles are isolated in shadow roots, and the pages are drawn in a frame of their own. See [komalang.org](https://komalang.org).

[Japanese translation](README.ja.md)

> This package is not published yet. Its name, licence and any hosted copy are still to be decided.

## Serve the files

The package is a folder of static files, `dist/`. Copy it to your site, or to another origin you control, and load its loader with one module script:

```html
<script type="module" src="/koma-embed/loader.js"></script>
```

Serve the folder as it is. `loader.js` finds its chunks and `frame.html` beside itself, so do not pass it through a bundler; copy `dist/` as static assets instead. Nothing loads until an embed is on screen or touched, and pages without an embed load no other script.

## Embed a sample

```html
<koma-playground file="orchard.koma">
  <script type="text/koma">
    ===
    title: Orchard notes
    theme: default
    ===

    +++

    [title: Pears ripen late]
    [main:
      - Twelve rows in the north field.
    ]
  </script>
  <img src="orchard-1.svg" alt="A slide titled Pears ripen late" />
</koma-playground>
```

Without scripts, the text and the picture stay readable. The picture is the page `koma export` drew; the frame loads only when the reader edits the text or opens a page with no picture.

| Attribute | Meaning |
| --- | --- |
| `src` | A `.koma` file to read instead of the child `<script type="text/koma">` or `<pre>` |
| `lang` | `en` or `ja`; the page's language by default |
| `base` | Where the sample's pictures and files are found; the page's address by default |
| `appearance` | `light` or `dark` for the controls; the reader's setting by default |
| `file` | The file name a playground shows |
| `bare` | A playground without headings or file name, with a short editing hint |
| `source-first` | A playground with the source on the left at wider widths |

`<koma-editor>` sends `koma-change` with the text after typing pauses. `<koma-preview>` sends `koma-drawn` with the page count.

## Serve from another origin

The folder may be served from another origin than the pages that embed it, such as `https://assets.example.test/koma-embed/`. The embed and its frame write only to each other's origin and read only each other's messages.

- Send `Access-Control-Allow-Origin` for the folder's scripts, since a page loads them as cross-origin modules.
- Let the pages that embed it frame `frame.html`: no `X-Frame-Options`, and `frame-ancestors` naming them.
- The frame reads the sample's pictures and files from `base` on the page's origin. Pictures need nothing more; files the text reads, such as data or a theme, need CORS from that origin.

## Content Security Policy

A page that embeds the package needs no inline script, inline style or `unsafe-eval`. With the folder at `https://assets.example.test`:

```text
script-src 'self' https://assets.example.test; frame-src https://assets.example.test
```

The folder can send this policy with `frame.html`, for a page at `https://course.example.test`:

```text
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://course.example.test; font-src 'self' blob: data:; connect-src 'self' blob: data: https://course.example.test; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors https://course.example.test
```

## Privacy

The embeds load only the page's own files and this folder. They carry no analytics and make no request to komalang.org or any third party.

## Licences

The package's own licence is not decided yet. Third-party notices are in `dist/notices.txt`; the Noto CJK font slices are under the SIL Open Font License 1.1 (`dist/fonts/cjk/OFL.txt`).

## Development

This package is built from the Koma repository's `packages/koma/src/embed/`. From its root:

```sh
npm run embed:build       # The loader, chunks, frame, font slices and notices (dist/)
npm run embed:pack-check  # Pack, check the files, install outside the repository and run the embeds from another origin
```
