# Attribute value types and lists

The lexical rules determine an attribute value's type. Only values with a lexical type can omit quotes. Write multiple values as a parenthesised list such as `(a, b)`. The attribute determines allowed units and whether a value is a colour or reference (LANG-004 in the [language specification](language.md)). See `AttributeValue` in the [grammar](language.md#grammar). Draft [figure and chart](figure-chart.md) attributes such as `labels` use the same syntax.

## Value types

- **LANG-036 (agreed)** An attribute's value has one of seven kinds, decided by how it is written; only a value that is not a string or a list may go unquoted.

  **How to write it**

  | Kind | Form | Examples |
  | --- | --- | --- |
  | Word | a letter, then letters, digits, `-` and `_` | `end`, `elbow`, `stix2`, `fig-3` |
  | Number | a CSS number (a sign, a fraction, an exponent) | `2`, `-0.5`, `.5`, `1e-3` |
  | Percentage | a number and `%` | `40%`, `-5%` |
  | Length | a number and a CSS unit | `240px`, `0px`, `2em` |
  | `#` value | `#`, then letters, digits, `-` and `_` (as an `#id`) | `#plot`, `#2d287f`, `#図1` |
  | String | always double-quoted | `"assets/fig.svg"`, `"Distance from the nest"`, `"sin(x); cos(x)"` |
  | List | values apart by commas in parentheses | `(0, 40)`, `("a", "b")` |

  ```koma
  [image x=10% w=240px src="assets/decay.svg" alt="How sound fades" crop=(0, 0, 10%, 0):]
  [box #clap x=10% y=40% w=20%:]
  [box #wall x=70% y=40% w=20%:]
  [line from=#clap to=#wall arrow=end:]
  ```

  **Details**

  - A number is a CSS `<number>`: a sign `+` or `-`, `1.5` and `.5` (`1.` is not a number), and an exponent with `e` or `E`. A dimension consists of a number and a CSS unit (lengths, angles, times, resolutions and `fr`; case does not matter). Which units an attribute takes stays as LANG-004 says (`%` and `px` for `x`, `w` and the like, `px` for a line's ends); any other CSS unit is `bad-unit`. A number with a unit CSS does not have (`3foo`) has no kind.
  - A `#` value: a colour (`#` and 3, 4, 6 or 8 hexadecimal digits, as in CSS) and a reference to an element (`from=#a`) are the same `#` value as written, and the attribute decides which it is (as CSS's hash). `from=#abc` reads as a reference, never a colour.
  - Only a word, a number, a percentage, a dimension or a `#` value may go unquoted. A value starting with `:`, a blank, `/` or `.`, or holding Japanese, an emoji, a URL or an expression (`drive(t)`) is a string and is quoted. An unquoted value of no kind (`src=assets/a.svg`, `alt=日本語`, `marker=⚠`, `f=drive(t)`) keeps its source, reads as a string, is reported as `invalid-unquoted-scalar` (warning) and has one fix that adds the quotes. The fix keeps what is read, so `koma check --write` and `koma format --write` make it. On a length attribute, a value of no kind is reported by `missing-unit` or `bad-unit`.
  - A quoted value on an attribute of a set kind (a length; a number such as `step`, `rotate` or `weight`; a word such as `arrow`; an attribute that takes a list) reads as it does unquoted (`w="240px"`), and the formatter (LANG-019) takes the quotes off. On an attribute with no definition (`data-` and the like), a quoted value is kept apart as a string.
  - A number written with a sign, a fraction or an exponent (`+1`, `.5`, `1e3`) on a text attribute (`label`, `id` and the like) reads as the text it was written as.
  - Escapes inside a string are as in JSON (an invalid one is `bad-value`). `style="…"` stays a string of CSS declarations.

  - Test: Unit tests cover each lexical type, CSS number and unit boundaries, `#` values, the `invalid-unquoted-scalar` diagnostic and fix, equal semantics for quoted lengths, and removal of unneeded quotes. Property tests check that quoting a valid unquoted value preserves its meaning.

  Principle: Lexical structure determines the kind of value. Quoting leaves valid types unchanged.

## Lists

- **LANG-037 (agreed)** Several values are written as a list: values apart by commas in parentheses.

  **How to write it**

  ```koma
  [curve f="x -> sin(x)" domain=(-pi, pi) range=(-1, 1):]
  [table src="assets/results.csv" widths=(1, 3, 2):]
  [line .smooth points=((430, 500), (760, 300), (1160, 300)):]
  ```

  **Details**

  - A list is written in parentheses only. Square brackets are never used for values, and there is no other form for a tuple.
  - An item is a value of a kind (a word, a number, a percentage, a dimension, a `#` value or a string, LANG-036) or a list. Blanks around a comma are free; the formatter writes `(a, b)` (one space after each comma, none inside the parentheses). An empty list `()` and a list of one item `(a)` may be written; the attribute decides whether they mean anything.
  - An unquoted value starting with `(` is a list when its first parenthesis closes at its end, or never closes. A value whose parenthesis closes before its end (`(1-x)*x`, `(draft)v2`) is no list but a value of no kind (LANG-036).
  - An item of more than one word (`2 * pi`, `-pi`) is an expression, read only by the attributes that take expressions (`domain` and `range`). Parentheses inside an expression pair (`(0, (1 + 2) * pi)`). An expression on any other attribute is `bad-value`.
  - An item of `crop` is a percentage from 0, or `0`; an item of `widths` is a number above 0 (both written as CSS numbers).
  - Each attribute takes its own number of items; another number is reported as `bad-value`, the attribute has no effect and the source is kept: `crop` takes 4 (top, right, bottom, left, in the order of CSS `inset()`), `domain` and `range` 2, `points` two or more lists of two numbers (`points=((0, 0), (100, 50))`), `widths` one or more (as many as the table has columns).
  - A trailing comma (`(a, b,)`), an empty item (`(a, , b)`) and a parenthesis left open are reported as `bad-value`; the attribute has no effect and the source is kept. A list left open ends at a `:` or `]` outside quotes, or at a blank before the next `key=`, so the attributes after it are read as their own. Neither the app nor MCP `setAttributes` rewrites a tag holding a list left open.
  - The `:` that ends a tag is the first `:` outside quotes and lists (a `:` or `]` in a string inside a list is the value's). A list does not run across lines.
  - The attributes that take a list: `crop=(top, right, bottom, left)`, `widths=(…)`, `domain=(left, right)`, `range=(bottom, top)`, `points=((x, y), …)` (pairs of unitless logical px).
  - There are no dictionaries (`{…}`). Pairs of a name and a value are attributes, and nesting is written with child elements. A `{` at the start of an attribute's value is reserved and is `bad-value` unquoted.

  - App: The Properties panel, canvas crop, line point and table width controls, and MCP `setAttributes` (MCP-006) write lists in canonical form.
  - Test: Unit tests cover list tokens, spaces and formatting, expressions, nesting, trailing commas, colon-bearing string items, and counts. Property tests check that whitespace preserves the items and formatting is idempotent.

  Principle: Use one parenthesised notation for multiple values. Each attribute defines what its items mean.

## Syntax tree

- **KAST-003 (agreed)** An attribute assignment in the syntax tree (a `tagToken` of kind `attributeAssignment`) carries the kind of its value as written, and the items of a list.

  **Details**

  - `valueKind`: `word`, `number`, `percentage`, `dimension`, `hash`, `quotedString`, `valueList` or `invalid` (an unquoted value of no kind, or a string or list that cannot be read). `value` is the word as written.
  - A list has `items` (each with `valueKind`, `value` and `position`, and a list item has its own `items`; an expression item's `valueKind` is `expression`).
  - What an attribute means (whether it takes a unit, a colour or a reference) is not in it: the semantic stage (the diagnostics in language-semantics.md) decides that.

  - Test: Unit tests cover `valueKind` for each type and the `items` and positions in a list.

  Principle: The syntax tree records the value form visible in the source. Semantic processing determines units and use.
