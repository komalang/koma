# Koma Slides

![Koma Slides live preview in VS Code](https://raw.githubusercontent.com/komalang/koma/main/extensions/vscode/marketplace/media/preview.gif)

Write slide decks in plain text (`.koma`) and preview them live beside your source — with syntax highlighting, completions, diagnostics, and LaTeX math built right into Visual Studio Code.

## Highlights

- **Live side-by-side preview** — updates as you type, with slide navigation (`Previous` / `Next`).
- **Built for technical talks** — inline and display math, custom themes, and relative local images/SVGs.
- **Full `.koma` language support** — TextMate syntax highlighting, LSP completions, and real-time diagnostics.
- **100% local & private** — renders inside VS Code with no cloud uploads and no separate CLI install required.

## Quick start

1. Open a `.koma` file in a trusted local workspace.
2. Click the preview icon in the editor toolbar, or run **Koma: Open Preview to the Side** from the Command Palette.
3. Keep editing — the preview updates automatically as you type.

```koma
===
theme: talk
size: 16:9
===

# Hello, Koma Slides

Plain-text slides with inline math $E = mc^2$ and live preview.

+++

# Next Slide

- Version-controlled in Git
- Easy for both humans and coding agents to edit
```

## Visual canvas editing

When you want to arrange slides visually or present the deck, open the same `.koma` file in [KomaDocs](https://komadocs.com/) on macOS or the web. See the [Koma language reference](https://komalang.org/spec/) for full syntax and examples.

## Requirements

- VS Code 1.146.0 or later (macOS, Windows, or Linux)
- A trusted local workspace for slide preview and local images

Licensed under Apache-2.0. Third-party notices are included.
