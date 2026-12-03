# Inline styles in Koma text

Accepted (FP-004, THM-009, LANG-011).

The Properties panel edits the active element as a whole. The separate range-format panel and dedicated `span style` writer are retired. Existing Markdown keyboard shortcuts remain a separate editing path.

Parse supported `<u>`, declared `span class`, and supported `span style` as typed nodes with fixed rendering elements. Preserve unknown, incomplete and crossing tags, along with arbitrary HTML, in source. Opening Properties or editing an element attribute leaves local inline notation intact.

Bind input to the document revision, target, and page when a focused or pointer-based edit starts, and verify them again at commit. An edit followed by Undo to the same source does not revive an old action. Moving the pointer to another field cannot attach a new revision to the first field's pending value. Beginning or ending composition invalidates stale transactions. Moving focus to Properties keeps the in-place editor and text selection. Suppress an ordinary focus change from a panel pointer during composition. The sibling overlay mirrors the active element's computed typography and existing CSS variables, including inherited and element-specific values. Strong emphasis and local formatting keep their current rules.

A single panel purpose keeps the meaning of each field stable across focus changes. Matching the target and document revision protects source and history without changes to the usual reader or save path.

`src/app/editing/format-editing.test.ts` checks the Properties panel, MainDocument, and in-place editor together. Real UI, IME, and save dialogs require manual verification.
