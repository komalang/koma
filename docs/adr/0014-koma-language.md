# ADR-0014: Koma source and its element model

Accepted. The [language specification](../spec/language.md) defines current syntax. The [parser and AST boundary](parser-and-koma-ast.md) records the resulting implementation.

## Context

Inferring slide structure from Markdown headings and frontmatter created surprises on reload, including moving content to another slot or slide. Adding custom constructs also reduced the benefit of general-purpose Markdown tools. Theme CSS alone left placement implicit.

## Decision

Use `.koma` as the canonical source for a document's tree of placed elements. Brackets and a colon delimit an authored element, as in `[name #id .class attributes: content]`. Write Markdown and LaTeX in the body. Document settings use `===`, page settings use `---`, and page breaks use `+++` (LANG-003). Parse from syntax and keep reserved delimiter suffixes, with diagnostics when applicable. Only explicit formatting normalises delimiter length. Use document CSS and page classes for style.

The core tree represents elements, page and notes roles, and text. Its internal vocabulary and relationship to Pandoc were migration tools, not an external contract (LANG-013, ADR-0020). A bracketed debug representation is available for tests. Rendering, export, and editing consume the derived model. Authored source and its ranges remain canonical. GUI writes use selected source ranges rather than serialising the entire tree (LANG-014). Layout defaults and user-authored positions apply as specified in LANG-009.

## Resolving element names

`readWritten` preserves source structure and unfamiliar names. Asset ownership, ID duplication, and attribute edits use the written tree even before the theme resolves. `resolve` checks built-in names and layout fields declared by the effective theme. Report an unknown name at its source range and keep its content and children as an unstyled fallback box. Isolate misplaced notes before footnote gathering. Retain the written tree for re-resolution.

The source pane and canvas use the same theme definitions. Mark invalid names with a diagnostic and keep their content. Unknown element content remains available in canvas and export, with a resolved diagnostic from the CLI. Notes are handled through their own syntax.

## Options considered

| Option | Trade-off |
| --- | --- |
| Keep adding Markdown extensions | Preserves the old format and continues to infer structure. |
| Put custom source in HTML comments | Hides it from other viewers, but ranges and nesting become harder to represent and tools can drop comments. |
| XML or HTML core | Has tooling, but source-preserving round trips are harder and the format requires careful parsing boundaries. |
| Open-ended names with `@name` | Avoids a closing delimiter and requires another way to express nesting and distinguish mentions. |
| Bracketed elements with Markdown bodies | Gives explicit ranges and nesting. Authors learn the element notation and escape delimiter-like text as specified. |

The prototype compared 35 delimiter and nesting cases.

## Migration and editing

Introduce the language reader and source-preserving writer, isolate the old syntax from the rendering stack, then route editing through writers. The writer API in `src/core/edit/writers.ts` covers page actions, layout changes, box actions, insertion, figures, notes, and document settings. Editor, Properties, and action support are app concerns. Keep target matching and minimal attribute writes with the shared operations.

The old Markdown document parser and writer and `core/syntax/` were removed. The proposed implicit conversion reader was not shipped. Recovery alone reads stored content from the old format. The source and model boundaries in ADR-0016 guide further changes. Run source round-trip acceptance (LANG-015) and browser regressions when changing the path. Revisit the design if an operation needs such broad rewrites that round-trip preservation is lost.
