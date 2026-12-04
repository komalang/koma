# Theme cascade layer and custom tag names

Accepted for THM-021 and LANG-007.

Document CSS follows theme CSS. Putting themes in a layer lets ordinary document declarations win even against a more specific theme selector. Place all theme stylings, including the built-in slide foundation, validated theme and generated CSS, and isolated theme keyframes, in `koma-theme`. Keep document CSS, page styles, and element styles unlayered. Specificity and source order still apply within the same layer.

- `packages/koma/src/render/slide-layer.css` imports `slide.css` into the layer. The editor, presenter, export, embed, and VS Code preview use this entry point.
- Pass all injected theme styles through `inThemeLayer` in `packages/koma/src/render/theme-layer.ts`. This includes editing, presenter view, export preparation, theme preview, and isolated animation styles. HTML export copies the resulting layered CSS.
- The validator reserves `@layer` to Koma, which defines layer order.
- Theme tags use valid HTML custom-element names with a hyphen. Built-in names have no hyphen. `themeTags` validates declarations, reports invalid names without rewriting the theme, and leaves their document occurrences to `unknown-tag` fallback.

Ordinary unlayered rules beat layered rules. CSS reverses the order for `!important`. Built-in important rules for table measurement and the Bar box's single edge resist document important styles. Official themes add no important rules. Inline important styles take precedence. Component chrome also remains unlayered.

Browsers that predate cascade layers omit the themed rules in exported HTML. Static outputs also cancel animation through `cancelStaticAnimations`, including when a theme defeats an unlayered stopping rule. Opening a `theme.koma` for editing puts its preview CSS in the same layer as when the theme is used by another document.

Increasing specificity would merely move the conflict and could reorder document rules. Wrapping the foundation at its entry point avoids reindenting the source sheet. A build plugin would have to cover each build independently. Revisit when adding another authoring tier or allowing authors to use layers.
