# Built-in theme comparison

Default is a general-purpose theme for research and teaching. Talk uses larger text and generous spacing. Report fits figures, tables, and notes. Their typography, layouts, and content density differ. Each `theme.koma` defines its appearance and layouts.

Each theme supplies `cover`, `section`, `content`, and `outline` layouts alongside the built-in `blank` layout. Set columns within `content` using adjacent `[col:]` elements. `default.koma`, `talk.koma`, and `report.koma` explain the same fictional research. Their `.ja.koma` counterparts are Japanese translations. The figures and values are fictional.

In the app, open this folder and choose a deck. Select a folder theme in Properties. From the repository root, run `npm run koma -- check examples/presets/default.koma --layout` or `npm run koma -- convert examples/presets/default.koma --to pdf -o /tmp/default.pdf`. Keep the referenced `assets/` with a copied deck. Theme documents leave deck contents intact.

Select an official theme with `theme: default`, `theme: talk`, or `theme: report`. Their canonical sources are in `packages/koma/src/core/themes/`. The copies in `themes/` exercise folder theme loading, and unit tests compare them. Each official theme has an `outline` layout with large, widely spaced numbering. Default and Report have a section subtitle. Talk uses the title alone. Default combines Noto Sans CJK JP for body text and New Computer Modern for maths and shares slot roles with Report. See the [paper overview starter](../starters/README.md) for a seven-page document outline. PDF and PowerPoint verification covers the specified export behaviour. General accessibility and arbitrary CSS reproduction are outside that verification.
