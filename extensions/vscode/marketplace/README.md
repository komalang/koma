# Koma Slides

![Koma Slides live preview in VS Code](https://raw.githubusercontent.com/komalang/koma/main/extensions/vscode/marketplace/media/preview.gif)

Write slide decks in plain text (`.koma`) and preview them live beside your source — with syntax highlighting, completions, diagnostics, and LaTeX math built right into Visual Studio Code.

## Highlights

- **Live side-by-side preview** — updates as you type, including the style sheets your deck names with `css:` and the images they use.
- **Follows your cursor** — moving the cursor into another slide shows that slide; paging in the preview stays put while you edit.
- **Keyboard and zoom** — `←` / `→`, `Page Up` / `Page Down`, `Home` / `End` to page; `Cmd`/`Ctrl` + `=` / `-` / `0` to zoom in, out, or back to Fit. Click the page number to jump to a slide.
- **Export to PDF, HTML, or PowerPoint** — from the preview's **Export** menu or the Command Palette. PDF uses a local Chrome, Chromium, or Edge.
- **Full `.koma` language support** — syntax highlighting, completions, diagnostics, LaTeX math, themes, and local images/SVGs.
- **Local and private** — renders inside VS Code with no cloud uploads and no separate CLI install.

## Quick start

1. Open a `.koma` file in a trusted local workspace.
2. Click the preview icon in the editor toolbar, or run **Koma: Open Preview to the Side** from the Command Palette.
3. Keep editing — the preview updates automatically as you type.

```koma
===
theme: default
size: 16:9
css: style.css
===
[title: Hello, Koma Slides]
[subtitle: Plain-text slides with live preview]
[main:
  [box.card: Inline math like $E = mc^2$ renders as you type.]
]
+++
[title: Why plain text?]
[subtitle: Slides that live next to your code]
[main:
  [col:
    [box.tint: Version-controlled in Git]
  ]
  [col:
    [box.tint: Easy for humans and coding agents to edit]
  ]
]
```

To export, choose **Export** in the preview toolbar, or run **Koma: Export to PDF**, **Koma: Export to HTML**, or **Koma: Export to PowerPoint**.

## Visual canvas editing

When you want to arrange slides visually or present the deck, open the same `.koma` file in [KomaDocs](https://komadocs.com/) on macOS or the web. See the [Koma language reference](https://komalang.org/spec/) for full syntax and examples.

## Requirements

- VS Code 1.146.0 or later (macOS, Windows, or Linux)
- A trusted local workspace for slide preview and local images
- For PDF export: Google Chrome, Chromium, or Microsoft Edge (or set `KOMA_CHROMIUM_EXECUTABLE_PATH`)

Licensed under Apache-2.0. Third-party notices are included.
